"""Conversão de leituras brutas (ADC do XBee) em grandezas físicas — BEESP MF."""
from typing import Optional

ADC_MAX = 1023.0
ADC_REF_MV = 1200.0


def adc_to_mv(counts: int, vref_mv: float = ADC_REF_MV) -> float:
    return counts / ADC_MAX * vref_mv


def temperature_c(counts: int, vref_mv: float = ADC_REF_MV) -> float:
    """temp = (((val/1023)*vref) - 500) / 10"""
    return round((adc_to_mv(counts, vref_mv) - 500.0) / 10.0, 1)


def humidity_pct(counts: int, vref_mv: float = ADC_REF_MV) -> float:
    """Fórmula do sensor da BEESP MF (divisor 108,2/33,2, Vsupply 5000 mV)."""
    mv = adc_to_mv(counts, vref_mv)
    value = ((mv * 108.2 / 33.2) / 5000.0 - 0.16) / 0.0062
    return round(max(0.0, min(100.0, value)), 1)


def supply_voltage_v(counts: int) -> float:
    """Canal SUPPLY (bit 7) do 0x92: contagens * 1200/1024 mV."""
    return round(counts * 1200.0 / 1024.0 / 1000.0, 2)


def battery_pct(volts: float, vmin: float = 2.1, vmax: float = 3.3) -> int:
    pct = (volts - vmin) / (vmax - vmin) * 100.0
    return int(max(0, min(100, round(pct))))


def decode_io(sample_analog: dict, dev: dict) -> dict:
    """Gera os campos de telemetria a partir das contagens ADC.

    O mapeamento canal->grandeza vem do cadastro do dispositivo
    (`adc_temp`, `adc_hum`), pois depende da fiação da BEESP MF.
    """
    out: dict = {}
    vref = float(dev.get("vref_mv") or ADC_REF_MV)
    t_ch: Optional[str] = dev.get("adc_temp")
    h_ch: Optional[str] = dev.get("adc_hum")
    if t_ch and t_ch in sample_analog:
        out["temperature"] = temperature_c(sample_analog[t_ch], vref)
    if h_ch and h_ch in sample_analog:
        out["humidity"] = humidity_pct(sample_analog[h_ch], vref)
    if "SUPPLY" in sample_analog:
        v = supply_voltage_v(sample_analog["SUPPLY"])
        out["battery_v"] = v
        out["battery_pct"] = battery_pct(v)
    return out
