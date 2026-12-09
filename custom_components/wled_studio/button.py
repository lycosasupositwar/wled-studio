"""Button entities for WLED Studio quick actions."""
from __future__ import annotations

from homeassistant.components.button import ButtonEntity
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
            WLEDStudioActionButton(coordinator, entry.entry_id, "blackout", "WLED Studio Blackout", "mdi:power-off", "/api/blackout"),
            WLEDStudioActionButton(coordinator, entry.entry_id, "stop", "WLED Studio Arrêter", "mdi:stop", "/api/effect/stop"),
            WLEDStudioActionButton(coordinator, entry.entry_id, "clock", "WLED Studio Horloge & Météo", "mdi:weather-partly-cloudy", "/api/clock/start"),
            WLEDStudioActionButton(coordinator, entry.entry_id, "playlist", "WLED Studio Playlist 24/7", "mdi:playlist-play", "/api/playlist/start"),
        ]
    )


class WLEDStudioActionButton(CoordinatorEntity[WLEDStudioCoordinator], ButtonEntity):
    def __init__(
        self,
        coordinator: WLEDStudioCoordinator,
        entry_id: str,
        key: str,
        name: str,
        icon: str,
        endpoint: str,
    ) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry_id}_{key}"
        self._attr_name = name
        self._attr_icon = icon
        self._endpoint = endpoint

    async def async_press(self) -> None:
        await self.coordinator.async_post(self._endpoint)
