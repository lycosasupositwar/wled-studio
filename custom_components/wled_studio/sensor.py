"""Sensor entity for WLED Studio live status & telemetry."""
from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import WLEDStudioCoordinator


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: WLEDStudioCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([WLEDStudioStatusSensor(coordinator, entry.entry_id)])


class WLEDStudioStatusSensor(CoordinatorEntity[WLEDStudioCoordinator], SensorEntity):
    _attr_name = "WLED Studio Statut"
    _attr_icon = "mdi:led-strip-variant"

    def __init__(self, coordinator: WLEDStudioCoordinator, entry_id: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry_id}_status"

    @property
    def native_value(self) -> str:
        stats = self.coordinator.data.get("stats", {})
        stream = stats.get("stream", {})
        srv = stats.get("server", {})
        if not stream.get("active"):
            return "idle"
        if srv.get("running"):
            return str(srv.get("effect", "running"))
        return str(stream.get("source", "live"))

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        stats = self.coordinator.data.get("stats", {})
        stream = stats.get("stream", {})
        as_data = stats.get("audioSync", {})
        return {
            "fps": round(float(stream.get("fps", 0)), 1),
            "kbps": round(float(stream.get("kbps", 0)), 1),
            "active_devices": stream.get("activeDevices", 0),
            "canvas": f"{stream.get('canvasWidth', 0)}x{stream.get('canvasHeight', 0)}",
            "audiosync_active": bool(as_data.get("active", False)),
            "audiosync_sender": as_data.get("senderIp", ""),
        }
