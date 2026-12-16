"""DWD ICON-D2 (2.2 km) from the Deutscher Wetterdienst Open Data server.

Since December 2026 DWD publishes it only on the "v1" tree, one uncompressed GRIB2 file per
parameter, level, run and step, on the native unstructured (triangular) ICON grid:

    .../v1/m/icon-d2/p/T_2M/r/2026-12-10T03:00/s/PT024H00M.grib2
    .../v1/m/icon-d2/p/T/lvt1/100/lv1/85000/r/2026-12-10T03:00/s/PT024H00M.grib2  (level in Pa)

Fields are remapped to a regular 0.02° grid with the nearest model cell, like ICON-CH. The cell
centres come from the CLAT/CLON files of the run itself and are cached on disk by grid uuid.
Domain ~43.0–58.2°N, -4.2–20.5°E, with a curved southern edge at ~43.4–43.6°N between 4 and 17°E:
it covers Northern Italy (the southern strip of the box stays NaN).
"""
from __future__ import annotations

import logging
from datetime import datetime

import httpx
import numpy as np

from ..config import BBox, get_data_dir
from ..grid import Field
from ..variables import Variable
from . import ModelInfo, NotAvailable
from .meteoswiss import Regridder, decode_unstructured

log = logging.getLogger("weathermaps.icon_d2")

MODEL = ModelInfo(
    id="icon-d2", base="ICON",
    label="ICON-D2 2 km",
    resolution=0.02,
    cycles=(0, 3, 6, 9, 12, 15, 18, 21),
    delay_hours=1.5,
    max_step=48,
    country="de",
    description=(
        "Modello del servizio meteo tedesco (DWD) a 2,2 km sull'Europa centrale e le Alpi. "
        "Una corsa ogni 3 ore fino a +48h: il più aggiornato. Il suo dominio inizia a circa 43,5°N, "
        "quindi non copre la fascia più a sud della mappa."
    ),
)

ROOT = "https://opendata.dwd.de/weather/nwp/v1/m/icon-d2/p"
DLAT = DLON = 0.02
ISOBARIC = 100  # GRIB2 type of level "isobaric surface": the level is in Pa

_regridders: dict[tuple[str, str], Regridder] = {}


def file_url(param: str, run: datetime, step: int, level_hpa: str | None = None) -> str:
    lev = f"/lvt1/{ISOBARIC}/lv1/{int(level_hpa) * 100}" if level_hpa else ""
    return f"{ROOT}/{param.upper()}{lev}/r/{run:%Y-%m-%dT%H:%M}/s/PT{step:03d}H00M.grib2"


def url(run: datetime, step: int, variable: Variable) -> str:
    """E.g. .../p/TOT_PREC/r/2026-11-09T12:00/s/PT024H00M.grib2"""
    sel = variable.selectors["icon-d2"]
    return file_url(sel.param, run, step, sel.levelist if sel.levtype == "pressure-level" else None)


def _download(client: httpx.Client, href: str, what: str) -> bytes:
    resp = client.get(href)
    if resp.status_code == 404:
        raise NotAvailable(f"ICON-D2 {what} non disponibile")
    resp.raise_for_status()
    return resp.content


def _coordinates(client: httpx.Client, run: datetime, uuid: str) -> tuple[np.ndarray, np.ndarray]:
    """Cell centres (CLAT/CLON, published with every run at step 0), cached by grid uuid."""
    path = get_data_dir() / "static" / f"icon-d2-hgrid-{uuid}.npz"
    if path.exists():
        d = np.load(path)
        return d["lat"], d["lon"]
    log.info("icon-d2: downloading the grid coordinates (one-off)")
    coords = {}
    for name, short in (("CLAT", "tlat"), ("CLON", "tlon")):
        msgs = decode_unstructured(_download(client, file_url(name, run, 0), f"{name} {run:%Y%m%d%H}"))
        m = next((m for m in msgs if m["short_name"] == short), None)
        if m is None:
            raise LookupError(f"Coordinata {short} non trovata in {name} ICON-D2")
        if m["uuid"] != uuid:
            raise ValueError(f"Griglia ICON-D2 cambiata: {name} {m['uuid']} vs dati {uuid}")
        coords[short] = m["values"]
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez(path, lat=coords["tlat"], lon=coords["tlon"])
    return coords["tlat"], coords["tlon"]


def regridder_for(client: httpx.Client, run: datetime, uuid: str, bbox: BBox) -> Regridder:
    key = (uuid, bbox.key)
    if key in _regridders:
        return _regridders[key]
    path = get_data_dir() / bbox.key / f"icon-d2-regrid-{uuid}.npz"
    if path.exists():
        rg = Regridder.load(path)
    else:
        lat, lon = _coordinates(client, run, uuid)
        rg = Regridder.build(lat, lon, bbox, DLAT, DLON)
        rg.save(path)
        log.info("icon-d2: regular grid %dx%d, %.0f%% inside the domain",
                 rg.index.shape[1], rg.index.shape[0], 100 * rg.valid.mean())
    _regridders[key] = rg
    return rg


def fetch(client: httpx.Client, run: datetime, step: int, variable: Variable, bbox: BBox) -> Field:
    sel = variable.selectors["icon-d2"]
    at = 0 if sel.constant else step  # terrain: published at step 0 only
    msgs = decode_unstructured(_download(client, url(run, at, variable), f"{run:%Y%m%d%H} +{at}h"))
    if sel.short_name:
        msgs = [m for m in msgs if m["short_name"] == sel.short_name]
    if sel.step_range_prefix:
        msgs = [m for m in msgs if m["step_range"].startswith(sel.step_range_prefix)]
    if not msgs:
        raise LookupError(f"Nessun messaggio {sel} nel file ICON-D2")
    m = msgs[0]
    if m["grid_type"] != "unstructured_grid":
        raise ValueError(f"gridType inatteso per ICON-D2: {m['grid_type']}")
    rg = regridder_for(client, run, m["uuid"], bbox)
    return Field(values=rg.apply(m["values"]), lat0=rg.lat0, lon0=rg.lon0, dlat=rg.dlat, dlon=rg.dlon,
                 short_name=m["short_name"], step_range=m["step_range"], units=m["units"])
