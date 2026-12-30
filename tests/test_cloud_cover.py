"""Total cloud cover: the models that publish it, always in %, and the GFS message at the step (not the mean)."""
import numpy as np
import pytest

from app import series
from app.grid import Field, select
from app.variables import REGISTRY, menu


def test_models_and_menu():
    v = REGISTRY["tcc"]
    assert set(v.selectors) == set(REGISTRY["tp"].selectors) - {"arome-hd"}  # low, medium and high clouds only
    assert set(v.convert) == set(v.selectors) and v.units == "%" and v.kind == "instant"
    entry = next(m for m in menu() if m["id"] == "tcc")
    assert "mean" in entry["models"]
    assert "tcc" in series.SCALE and "tcc" in series.NATIVE  # meteogram: same cell as the map


@pytest.mark.parametrize("model_id", REGISTRY["tcc"].selectors)
def test_percent(model_id):
    # the IFS gives a 0-1 fraction; the AIFS, which otherwise shares its fields, already gives %
    overcast = 1.0 if model_id in ("ecmwf", "ecmwf-hres") else 100.0
    assert REGISTRY["tcc"].convert[model_id](np.array([0.0, overcast])).tolist() == [0.0, 100.0]


def test_gfs_takes_the_value_at_the_step():
    def field(step_range):
        return Field(values=np.zeros((2, 2)), lat0=42, lon0=4, dlat=0.25, dlon=0.25, short_name="tcc",
                     step_range=step_range)

    sel = REGISTRY["tcc"].selectors["gfs"]
    for order in (["24", "18-24"], ["18-24", "24"]):
        assert select([field(s) for s in order], sel).step_range == "24"
