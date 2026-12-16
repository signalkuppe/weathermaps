"""Wet bulb at 2 m (app/variables.py, wet_bulb_k)."""
import dataclasses
from datetime import datetime, timezone
from urllib.parse import parse_qs, urlparse

import httpx
import numpy as np
import pytest

from app.config import BBox
from app.fetcher import SOURCES, _fetch_field
from app.grid import Field
from app.sources import gfs
from app.sources import ecmwf
from app.variables import (REGISTRY, dewpoint_from_rh_k, terrain_from_pressure_m, wet_bulb_height_m, wet_bulb_k,
                           wet_bulb_zero_m)

K = 273.15


def test_dewpoint_from_relative_humidity():
    assert np.isclose(dewpoint_from_rh_k(293.15, 100), 293.15)
    assert np.isclose(dewpoint_from_rh_k(293.15, 50) - K, 9.255, atol=0.01)
    assert np.isnan(dewpoint_from_rh_k(293.15, 0))


@pytest.mark.parametrize("temperature, heights, pressure, surface, terrain, expected", [
    ([4, 2, -2], [2, 1000, 2000], [1000, 900, 800], 1000, 0, 1500),
    ([4, 2, 0], [2, 1000, 2000], [1000, 900, 800], 1000, 0, 2000),
    ([4, 2, 1], [2, 1000, 2000], [1000, 900, 800], 1000, 0, np.nan),
    ([-4, -2, -1], [2, 1000, 2000], [1000, 900, 800], 1000, 0, np.nan),
    ([4, np.nan, -2], [2, 1000, 2000], [1000, 900, 800], 1000, 0, np.nan),
    ([4, -9, -4], [1502, 1000, 2502], [850, 900, 750], 850, 1500, 2002),
    ([4, -9, -4], [2, 1, 1002], [1010, 1000, 900], 1010, 0, 502),
    ([4, -4, 2, -2], [2, 1002, 2002, 3002], [1000, 900, 800, 700], 1000, 0, 502),
    ([-4, 2, -2], [2, 1000, 2000], [1000, 900, 800], 1000, 0, 1500),
])
def test_zero_wetbulb_profile(temperature, heights, pressure, surface, terrain, expected):
    temperature = np.asarray(temperature) + K
    result = wet_bulb_zero_m(temperature, temperature, pressure, heights, surface, terrain)
    assert np.allclose(result, expected, equal_nan=True, atol=0.01)
    assert result.dtype == np.float32


def test_unsaturated_zero_below_dry_zero():
    temperature = np.array([4, -4]) + K
    dewpoint = dewpoint_from_rh_k(temperature, 70)
    result = wet_bulb_zero_m(temperature, dewpoint, [1000, 800], [2, 2002], 1000, 0)
    assert 2 < result < 1002


@pytest.fixture
def gfs_profile():
    def field(name, level_type, level, units, value):
        return Field(np.full((2, 2), value, dtype=np.float32), 42, 4, 0.25, 0.25,
                     short_name=name, units=units, level_type=level_type, level=level)
    fields = [
        field("sp", "surface", 0, "Pa", 101000),
        field("orog", "surface", 0, "m", 100),
        field("2t", "heightAboveGround", 2, "K", K + (1500 - 102) / 200),
        field("2d", "heightAboveGround", 2, "K", K + (1500 - 102) / 200),
    ]
    for level in gfs.WET_ZERO_LEVELS:
        height = (1010 - level) * 10 + 100
        fields.extend([
            field("t", "isobaricInhPa", level, "K", K + (1500 - height) / 200),
            field("r", "isobaricInhPa", level, "%", 100),
            field("gh", "isobaricInhPa", level, "gpm", height),
        ])
    return fields


def test_gfs_wet_zero_fetch(monkeypatch, gfs_profile):
    bbox = BBox(lat_min=42, lat_max=42.25, lon_min=4, lon_max=4.25)
    run = datetime(2026, 11, 12, 6, tzinfo=timezone.utc)
    requests = []

    def respond(request):
        requests.append(request)
        return httpx.Response(200, content=b"GRIB")

    monkeypatch.setattr(gfs, "decode_grib", lambda data: list(reversed(gfs_profile)))
    with httpx.Client(transport=httpx.MockTransport(respond)) as client:
        result = _fetch_field(gfs, client, run, 24, REGISTRY["hwzero"], bbox)
    assert np.allclose(result.values, 1500, atol=0.01)
    assert result.units == "m"
    assert len(requests) == 1
    params = parse_qs(urlparse(str(requests[0].url)).query, keep_blank_values=True)
    assert all(params[f"lev_{level}_mb"] == ["on"] for level in gfs.WET_ZERO_LEVELS)
    assert all(params[f"var_{name}"] == ["on"] for name in ("TMP", "RH", "HGT", "DPT", "PRES"))
    assert params["lev_surface"] == params["lev_2_m_above_ground"] == ["on"]
    assert params["leftlon"] == ["4"]
    assert params["rightlon"] == ["4.25"]
    assert REGISTRY["hwzero"].as_dict()["models"] == ["gfs"]


@pytest.mark.parametrize("defect", ["missing", "duplicate", "units", "grid"])
def test_gfs_wet_zero_rejects_bad_profile(gfs_profile, defect):
    bbox = BBox(lat_min=42, lat_max=42.25, lon_min=4, lon_max=4.25)
    if defect == "missing":
        gfs_profile.pop()
    elif defect == "duplicate":
        gfs_profile.append(gfs_profile[-1])
    elif defect == "units":
        gfs_profile[-1] = dataclasses.replace(gfs_profile[-1], units="m2 s-2")
    else:
        gfs_profile[-1] = dataclasses.replace(gfs_profile[-1], dlat=0.5)
    with pytest.raises(ValueError):
        gfs._wet_zero(gfs_profile, bbox)


def test_equation_with_constant_coefficient():
    temperature = np.array([30.0, 20.0, 5.0, -5.0])
    dewpoint = np.array([10.0, 10.0, -5.0, -15.0])
    pressure = np.array([1013.25, 850.0, 700.0, 600.0])
    wet_bulb = wet_bulb_k(temperature + K, dewpoint + K, pressure) - K
    vapor_pressure = 6.112 * np.exp(17.62 * dewpoint / (243.12 + dewpoint))
    saturation = 6.112 * np.exp(17.62 * wet_bulb / (243.12 + wet_bulb))
    assert np.allclose(saturation - 6.46e-4 * pressure * (temperature - wet_bulb),
                       vapor_pressure, atol=1e-7, rtol=0)


def test_reference_values():
    # psychrometric tables at 1013 hPa: T 20 °C, dew point 10 °C -> wet bulb ~14.2 °C
    tw = wet_bulb_k(np.array([20 + K]), np.array([10 + K]), 1013.25)[0] - K
    assert abs(tw - 14.2) < 0.15


def test_saturated_and_limits():
    t = np.array([5, -3, 30]) + K
    tw = wet_bulb_k(t, t, 850.0) - K  # saturated air: wet bulb = temperature
    assert np.allclose(tw, [5, -3, 30], atol=0.01)
    td = np.array([-10, -15, 5]) + K
    tw = wet_bulb_k(t, td, 850.0) - K
    assert np.all(tw <= t - K) and np.all(tw >= td - K)


def test_missing_stay_missing():
    tw = wet_bulb_k(np.array([np.nan, 10 + K]), np.array([5 + K, 5 + K]), 850.0)
    assert np.isnan(tw[0]) and np.isfinite(tw[1])


def test_registered_with_dew_point():
    v = REGISTRY["tw2m"]
    assert v.combine is wet_bulb_k
    assert all(sel.dew is not None for sel in v.selectors.values())
    assert all(sel.pressure is not None for sel in v.selectors.values())
    assert set(v.selectors) == set(REGISTRY["t2m"].selectors) - {"wrf", "moloch", "bolam", "moloch-isac", "arome-hd"}  # no surface pressure (MeteoHub) or dew point (AROME HD)


def test_local_pressure_and_missing():
    pressure = np.array([1013.25, 800.0, np.nan, 0.0, -1.0, np.inf])
    wet_bulb = wet_bulb_k(20 + K, 10 + K, pressure)
    assert wet_bulb[1] < wet_bulb[0]
    assert np.isnan(wet_bulb[2:]).all()


@pytest.mark.parametrize("model_id", REGISTRY["tw2m"].selectors)
@pytest.mark.parametrize("units,factor", [("Pa", 100.0), ("hPa", 1.0), ("kPa", 0.1)])
def test_fetch_with_local_pressure(monkeypatch, model_id, units, factor):
    variable = REGISTRY["tw2m"]
    selector = variable.selectors[model_id]
    pressure_hpa = np.array([[800.0, 1000.0]], dtype=np.float32)
    calls = []

    def fetch(source, client, run, step, var, bbox):
        selected = var.selectors[model_id]
        calls.append(selected)
        if selected == selector:
            values, field_units = np.full((1, 2), 20 + K), "K"
        elif selected == selector.dew:
            values, field_units = np.full((1, 2), 10 + K), "K"
        else:
            assert selected == selector.pressure
            values, field_units = pressure_hpa * factor, units
        return Field(values=values, lat0=42, lon0=4, dlat=0.25, dlon=0.25, units=field_units)

    monkeypatch.setattr("app.fetcher._fetch_with_retry", fetch)
    result = _fetch_field(SOURCES[model_id], None, datetime(2026, 11, 12, tzinfo=timezone.utc),
                          3, variable, BBox.parse("42,49,4,17"))
    expected = wet_bulb_k(20 + K, 10 + K, pressure_hpa)
    assert np.allclose(result.values, expected)
    assert result.values.dtype == np.float32
    assert calls == [selector, selector.dew, selector.pressure]


@pytest.mark.parametrize("units,lon0,shape", [("m", 4, (1, 2)), ("Pa", 5, (1, 2)), ("Pa", 4, (2, 2))])
def test_fetch_rejects_incompatible_pressure(monkeypatch, units, lon0, shape):
    variable = REGISTRY["tw2m"]
    selector = variable.selectors["gfs"]
    template = Field(values=np.full((1, 2), 280.0), lat0=42, lon0=4, dlat=0.25, dlon=0.25)

    def fetch(source, client, run, step, var, bbox):
        if var.selectors["gfs"] == selector.pressure:
            return dataclasses.replace(template, values=np.full(shape, 80000.0), lon0=lon0, units=units)
        return dataclasses.replace(template)

    monkeypatch.setattr("app.fetcher._fetch_with_retry", fetch)
    with pytest.raises(ValueError, match="pressione"):
        _fetch_field(SOURCES["gfs"], None, datetime(2026, 11, 12, tzinfo=timezone.utc),
                     3, variable, BBox.parse("42,49,4,17"))


def test_snow_limit_threshold():
    # saturated profile: wet bulb = temperature, 4 °C at the ground, -2 °C at 2000 m; +1.3 °C is crossed at 900 m
    temperature = np.array([4, 2, -2]) + K
    result = wet_bulb_height_m(temperature, temperature, [1000, 900, 800], [2, 1000, 2000], 1000, 0, 1.3)
    assert np.isclose(result, 1000 + (2 - 1.3) / 4 * 1000, atol=0.01)
    # cold down to the ground (snow to the ground): no crossing, missing like ICON's SNOWLMT
    cold = np.array([1, 0, -2]) + K
    assert np.isnan(wet_bulb_height_m(cold, cold, [1000, 900, 800], [2, 1000, 2000], 1000, 0, 1.3))


def test_terrain_from_surface_pressure():
    levels = [1000, 925, 850, 700]
    heights = np.array([[100.0], [770.0], [1460.0], [3000.0]])
    # on a level, between two levels (log-p) and below 1000 hPa (extended)
    assert np.isclose(terrain_from_pressure_m([925.0], levels, heights)[0], 770)
    middle = 770 + np.log(900 / 925) / np.log(850 / 925) * (1460 - 770)
    assert np.isclose(terrain_from_pressure_m([900.0], levels, heights)[0], middle)
    assert terrain_from_pressure_m([1020.0], levels, heights)[0] < 100


def test_snow_limit_models():
    models = REGISTRY["snowlmt"].as_dict()["models"]
    assert models == ["aifs", "ecmwf", "gfs", "icon-2i", "icon-2i-ruc", "icon-ch1", "icon-ch2", "icon-d2", "mean"]
    assert REGISTRY["snowlmt"].selectors["gfs"].wet_bulb_level == 1.3
    assert REGISTRY["hwzero"].selectors["gfs"].wet_bulb_level == 0


def test_gfs_snow_limit_fetch(monkeypatch, gfs_profile):
    """Same profile as the wet-bulb zero (1500 m): +1.3 °C is 260 m lower (-1 °C every 200 m)."""
    bbox = BBox(lat_min=42, lat_max=42.25, lon_min=4, lon_max=4.25)
    run = datetime(2026, 11, 12, 6, tzinfo=timezone.utc)
    monkeypatch.setattr(gfs, "decode_grib", lambda data: list(gfs_profile))
    with httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(200, content=b"GRIB"))) as client:
        result = _fetch_field(gfs, client, run, 24, REGISTRY["snowlmt"], bbox)
    assert np.allclose(result.values, 1500 - 1.3 * 200, atol=0.01)


@pytest.mark.parametrize("humidity", ["r", "q"])
def test_ecmwf_snow_limit_fetch(monkeypatch, humidity):
    """IFS (relative humidity) and AIFS (specific humidity): saturated profile, -1 °C every 200 m, 0 °C at 1500 m."""
    heights = {1000: 100, 925: 770, 850: 1460, 700: 3000, 600: 4200, 500: 5600}

    def field(value, units):
        return Field(np.full((2, 2), value, dtype=np.float32), 42, 4, 0.25, 0.25, units=units)

    def es(t_c):
        return 6.112 * np.exp(17.67 * t_c / (t_c + 243.5))

    def record(client, base, label, variable, step, sel, bbox, index_text=None):
        if sel.levtype == "sfc":
            return {"sp": field(100000, "Pa"), "2t": field(K + 7.0, "K"), "2d": field(K + 7.0, "K")}[sel.param]
        level = int(sel.levelist)
        t_c = (1500 - heights[level]) / 200
        if sel.param == "t":
            return field(K + t_c, "K")
        if sel.param == "gh":
            return field(heights[level], "gpm")
        if sel.param == "r":
            return field(100.0, "%")
        e = es(t_c)  # saturated specific humidity
        return field(0.622 * e / (level - 0.378 * e), "kg kg**-1")

    monkeypatch.setattr(ecmwf, "_index", lambda *a: "")
    monkeypatch.setattr(ecmwf, "fetch_record", record)
    var = REGISTRY["snowlmt"]
    result = ecmwf.fetch_wet_bulb_height(None, "base", "test", var, 24, var.selectors["ecmwf"],
                                         BBox(42, 42.25, 4, 4.25), humidity=humidity)
    assert np.allclose(result.values, 1500 - 1.3 * 200, atol=15)
    assert result.units == "m"
