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
            WLEDStudioActionButton(coordinator, entry.entry_id, "pet_show", "WLED Studio Tamagotchi Afficher LED", "mdi:television-play", "/api/pet/start"),
            WLEDStudioActionButton(coordinator, entry.entry_id, "pet_feed", "WLED Studio Tamagotchi Nourrir", "mdi:food-apple", "/api/pet/interact", {"action": "feed"}),
            WLEDStudioActionButton(coordinator, entry.entry_id, "pet_play", "WLED Studio Tamagotchi Jouer", "mdi:gamepad-variant", "/api/pet/interact", {"action": "play"}),
            WLEDStudioActionButton(coordinator, entry.entry_id, "pet_clean", "WLED Studio Tamagotchi Nettoyer", "mdi:broom", "/api/pet/interact", {"action": "clean"}),
            WLEDStudioActionButton(coordinator, entry.entry_id, "pet_heal", "WLED Studio Tamagotchi Soigner", "mdi:medical-bag", "/api/pet/interact", {"action": "heal"}),
            WLEDStudioActionButton(coordinator, entry.entry_id, "pet_light", "WLED Studio Tamagotchi Lumière", "mdi:lightbulb-on-outline", "/api/pet/interact", {"action": "light"}),
            WLEDStudioActionButton(coordinator, entry.entry_id, "pet_hatch", "WLED Studio Tamagotchi Éclore Œuf", "mdi:egg-easter", "/api/pet/interact", {"action": "revive"}),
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
        payload: dict | None = None,
    ) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry_id}_{key}"
        self._attr_name = name
        self._attr_icon = icon
        self._endpoint = endpoint
        self._payload = payload

    async def async_press(self) -> None:
        await self.coordinator.async_post(self._endpoint, self._payload)
