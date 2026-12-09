"""Number entity for WLED Studio master brightness."""
from __future__ import annotations

from homeassistant.components.number import NumberEntity, NumberMode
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
    async_add_entities([WLEDStudioBrightnessNumber(coordinator, entry.entry_id)])


class WLEDStudioBrightnessNumber(CoordinatorEntity[WLEDStudioCoordinator], NumberEntity):
    _attr_name = "WLED Studio Luminosité"
    _attr_icon = "mdi:brightness-6"
    _attr_native_min_value = 0
    _attr_native_max_value = 100
    _attr_native_step = 5
    _attr_native_unit_of_measurement = "%"
    _attr_mode = NumberMode.SLIDER

    def __init__(self, coordinator: WLEDStudioCoordinator, entry_id: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry_id}_brightness"

    @property
    def native_value(self) -> float:
        bri = self.coordinator.data.get("config", {}).get("matrix", {}).get("brightness", 1.0)
        return round(float(bri) * 100)

    async def async_set_native_value(self, value: float) -> None:
        matrix = dict(self.coordinator.data.get("config", {}).get("matrix", {}))
        matrix["brightness"] = max(0.0, min(1.0, value / 100.0))
        await self.coordinator.async_put("/api/matrix", matrix)
