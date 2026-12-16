"""ECMWF IFS 0.25° Open Data: index + byte-range download of the requested field only."""
from __future__ import annotations

import json
from datetime import datetime

import httpx
import numpy as np

from ..config import BBox
from ..grid import Field, crop, decode_grib, select
from ..variables import (GribSelector, Variable, dewpoint_from_rh_k, rh_from_q, terrain_from_pressure_m,
                         wet_bulb_height_m)
from . import ModelInfo, NotAvailable

MODEL = ModelInfo(
    id="ecmwf", base="globale",
    label="ECMWF IFS 0.25°",
    resolution=0.25,
    cycles=(0, 12),  # the 06/18 runs stop at 144h
    delay_hours=6,  # the 0.25° comes out two hours before the 0.1° (see ecmwf_hres)
    max_step=360,
    country="eu",
    short="ECMWF (0.25)",
    description=(
        "Modello globale del Centro Europeo (ECMWF), il riferimento per il medio termine. "
        "Dati aperti a 0,25° (circa 25 km), corse delle 00 e 12 UTC, qui fino a +192h. "
        "Esce circa due ore prima della stessa corsa a 0,1°. I rilievi alpini sono molto semplificati."
    ),
)

ROOT = "https://data.ecmwf.int/forecasts"


def base_url(run: datetime, step: int) -> str:
    """At 0.25° surface and pressure levels are in the same file (levtype tells the index lines apart)."""
    return f"{ROOT}/{run:%Y%m%d}/{run.hour:02d}z/ifs/0p25/oper/{run:%Y%m%d%H}0000-{step}h-oper-fc"


def find_in_index(index_text: str, variable: Variable, step: int, sel: GribSelector | None = None) -> tuple[int, int]:
    sel = sel or variable.selectors["ecmwf"]
    for line in index_text.splitlines():
        line = line.strip()
        if not line:
            continue
        rec = json.loads(line)
        if rec.get("param") != sel.param:
            continue
        if sel.levtype and rec.get("levtype") != sel.levtype:
            continue
        if sel.levelist and str(rec.get("levelist")) != sel.levelist:
            continue
        if str(rec.get("step")) not in (str(step), f"0-{step}"):
            continue
        return int(rec["_offset"]), int(rec["_length"])
    raise LookupError(f"{sel.param} non trovato nell'indice per step {step}")


def _index(client: httpx.Client, base: str, label: str, step: int) -> str:
    idx = client.get(base + ".index")
    if idx.status_code == 404:
        raise NotAvailable(f"{label} +{step}h non disponibile")
    idx.raise_for_status()
    return idx.text


def fetch_record(client: httpx.Client, base: str, label: str, variable: Variable, step: int, sel: GribSelector,
                 bbox: BBox, index_text: str | None = None) -> Field:
    """Downloads one message by its index line (shared by the ECMWF open data: IFS 0.25° and 0.1°, AIFS)."""
    if index_text is None:
        index_text = _index(client, base, label, step)
    offset, length = find_in_index(index_text, variable, step, sel)
    resp = client.get(base + ".grib2", headers={"Range": f"bytes={offset}-{offset + length - 1}"})
    if resp.status_code == 404:
        raise NotAvailable(f"{label} +{step}h grib non disponibile")
    resp.raise_for_status()
    if resp.status_code != 206 or not resp.content.startswith(b"GRIB"):
        raise ValueError(f"Risposta inattesa dal server ECMWF: {resp.status_code}")
    return crop(select(decode_grib(resp.content), sel), bbox)


# pressure levels of the profile for the fields computed from it (snowfall limit): up to about 5.5 km, like GFS
PROFILE_LEVELS = (1000, 925, 850, 700, 600, 500)


def fetch_wet_bulb_height(client: httpx.Client, base: str, label: str, variable: Variable, step: int, sel: GribSelector,
                          bbox: BBox, humidity: str = "r") -> Field:
    """Height (m above sea level) where the wet bulb drops below `sel.wet_bulb_level` going up, from the 2 m point and
    the pressure levels (variables.wet_bulb_height_m). The open data have no orography at every step: the ground
    height comes from the surface pressure and the heights of the levels. `humidity`: "r" relative humidity (IFS),
    "q" specific humidity (AIFS, which has no relative humidity)."""
    index_text = _index(client, base, label, step)

    def get(param: str, levtype: str, level: int | None = None, units: tuple[str, ...] = ()) -> Field:
        one = GribSelector(param=param, levtype=levtype, levelist=str(level) if level else None)
        field = fetch_record(client, base, label, variable, step, one, bbox, index_text)
        if units and field.units not in units:
            raise ValueError(f"{label}: unità inattese per {param} {level or ''}: {field.units}")
        return field

    surface = get("sp", "sfc", units=("Pa",))
    temperature_2m = get("2t", "sfc", units=("K",))
    dewpoint_2m = get("2d", "sfc", units=("K",))
    grids = []
    temperatures, dewpoints, heights = [], [], []
    for level in PROFILE_LEVELS:
        t = get("t", "pl", level, ("K",))
        hum = get(humidity, "pl", level)
        gh = get("gh", "pl", level, ("gpm", "m"))
        grids += [t, hum, gh]
        temperatures.append(t.values)
        rh = hum.values if humidity == "r" else rh_from_q(t.values, hum.values, level)
        dewpoints.append(dewpoint_from_rh_k(t.values, np.clip(rh, 0, 100)))
        heights.append(gh.values)
    for item in grids + [temperature_2m, dewpoint_2m]:
        if item.values.shape != surface.values.shape or item.grid_dict() != surface.grid_dict():
            raise ValueError(f"{label}: griglie diverse nel profilo")
    surface_hpa = surface.values / 100
    terrain = terrain_from_pressure_m(surface_hpa, PROFILE_LEVELS, np.stack(heights))
    height = wet_bulb_height_m(
        np.stack([temperature_2m.values] + temperatures),
        np.stack([dewpoint_2m.values] + dewpoints),
        np.stack([surface_hpa] + [np.full_like(surface_hpa, lv) for lv in PROFILE_LEVELS]),
        np.stack([terrain + 2] + heights),
        surface_hpa, terrain, sel.wet_bulb_level,
    )
    return Field(values=height, lat0=surface.lat0, lon0=surface.lon0, dlat=surface.dlat, dlon=surface.dlon,
                 short_name=variable.id, units="m")


def fetch(client: httpx.Client, run: datetime, step: int, variable: Variable, bbox: BBox) -> Field:
    sel = variable.selectors["ecmwf"]
    if sel.wet_bulb_level is not None:
        return fetch_wet_bulb_height(client, base_url(run, step), f"ECMWF {run:%Y%m%d%H}", variable, step, sel, bbox)
    return fetch_record(client, base_url(run, step), f"ECMWF {run:%Y%m%d%H}", variable, step,
                        variable.selectors["ecmwf"], bbox)
