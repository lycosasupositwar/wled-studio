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
    async_add_entities(
        [
            WLEDStudioStatusSensor(coordinator, entry.entry_id),
            WLEDStudioPetSensor(coordinator, entry.entry_id),
            WLEDStudioPetMetricSensor(coordinator, entry.entry_id, "hunger", "WLED Studio Tamagotchi Faim", "mdi:food-apple"),
            WLEDStudioPetMetricSensor(coordinator, entry.entry_id, "happiness", "WLED Studio Tamagotchi Bonheur", "mdi:heart"),
        ]
    )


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


class WLEDStudioPetSensor(CoordinatorEntity[WLEDStudioCoordinator], SensorEntity):
    _attr_name = "WLED Studio Tamagotchi"
    _attr_icon = "mdi:paw"

    def __init__(self, coordinator: WLEDStudioCoordinator, entry_id: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry_id}_tamagotchi"

    @property
    def native_value(self) -> str:
        pet = self.coordinator.data.get("pet", {}) or {}
        if not pet.get("species"):
            return "aucun"
        if not pet.get("alive"):
            return "ange"
        if pet.get("sick"):
            return "malade"
        if pet.get("lightsOff"):
            return "dort"
        return str(pet.get("mood") or "vivant")

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        pet = self.coordinator.data.get("pet", {}) or {}
        return {
            "species": pet.get("species", ""),
            "rarity": pet.get("rarity", ""),
            "variant": pet.get("variant", ""),
            "stage": pet.get("stage", ""),
            "mood": pet.get("mood", ""),
            "hunger": int(pet.get("hunger", 0)),
            "happiness": int(pet.get("happiness", 0)),
            "poop": bool(pet.get("poop", False)),
            "poop_count": int(pet.get("poopCount", 0)),
            "sick": bool(pet.get("sick", False)),
            "lights_off": bool(pet.get("lightsOff", False)),
            "alive": bool(pet.get("alive", False)),
            "age": int(pet.get("age", 0)),
            "generation": int(pet.get("generation", 0)),
            "care_mistakes": int(pet.get("careMistakes", 0)),
            "needs_attention": bool(pet.get("needsAttention", False)),
            "death_cause": pet.get("deathCause", ""),
        }


class WLEDStudioPetMetricSensor(CoordinatorEntity[WLEDStudioCoordinator], SensorEntity):
    _attr_native_unit_of_measurement = "%"

    def __init__(
        self,
        coordinator: WLEDStudioCoordinator,
        entry_id: str,
        field: str,
        name: str,
        icon: str,
    ) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry_id}_pet_{field}"
        self._attr_name = name
        self._attr_icon = icon
        self._field = field

    @property
    def native_value(self) -> int:
        pet = self.coordinator.data.get("pet", {}) or {}
        if not pet.get("species"):
            return 0
        return int(pet.get(self._field, 0))
