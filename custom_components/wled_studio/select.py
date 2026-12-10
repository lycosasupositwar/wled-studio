"""Select entities for WLED Studio effects and saved animations."""
from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, EFFECT_OPTIONS
from .coordinator import WLEDStudioCoordinator


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    coordinator: WLEDStudioCoordinator = hass.data[DOMAIN][entry.entry_id]
    async_add_entities(
        [
            WLEDStudioEffectSelect(coordinator, entry.entry_id),
            WLEDStudioAnimationSelect(coordinator, entry.entry_id),
            WLEDStudioStoryboardSelect(coordinator, entry.entry_id),
        ]
    )


class WLEDStudioEffectSelect(CoordinatorEntity[WLEDStudioCoordinator], SelectEntity):
    _attr_name = "WLED Studio Effet"
    _attr_icon = "mdi:sparkles"
    _attr_options = EFFECT_OPTIONS

    def __init__(self, coordinator: WLEDStudioCoordinator, entry_id: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry_id}_effect"

    @property
    def current_option(self) -> str | None:
        srv = self.coordinator.data.get("stats", {}).get("server", {})
        if srv.get("running") and srv.get("effect") in EFFECT_OPTIONS:
            return srv.get("effect")
        return None

    async def async_select_option(self, option: str) -> None:
        if option == "clock":
            await self.coordinator.async_post("/api/clock/start", {"color": "#22d3ee"})
        else:
            await self.coordinator.async_post("/api/effect/start", {"effect": option, "params": {"speed": 1.0, "scale": 1.0}})


class WLEDStudioAnimationSelect(CoordinatorEntity[WLEDStudioCoordinator], SelectEntity):
    _attr_name = "WLED Studio Animation"
    _attr_icon = "mdi:animation-play"

    def __init__(self, coordinator: WLEDStudioCoordinator, entry_id: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry_id}_animation"

    @property
    def options(self) -> list[str]:
        anims = self.coordinator.data.get("animations", [])
        return [a["name"] for a in anims if a.get("name")] or ["(Aucune animation)"]

    @property
    def current_option(self) -> str | None:
        srv = self.coordinator.data.get("stats", {}).get("server", {})
        eff = srv.get("effect", "")
        if srv.get("running") and eff.startswith("anim:"):
            name = eff[5:]
            if name in self.options:
                return name
        return None

    async def async_select_option(self, option: str) -> None:
        for a in self.coordinator.data.get("animations", []):
            if a.get("name") == option:
                await self.coordinator.async_post(f"/api/animation/play/{a['id']}")
                return


class WLEDStudioStoryboardSelect(CoordinatorEntity[WLEDStudioCoordinator], SelectEntity):
    _attr_name = "WLED Studio Storyboard"
    _attr_icon = "mdi:movie-open-play"

    def __init__(self, coordinator: WLEDStudioCoordinator, entry_id: str) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{entry_id}_storyboard"

    @property
    def options(self) -> list[str]:
        sbs = self.coordinator.data.get("config", {}).get("storyboards", [])
        return [s["name"] for s in sbs if s.get("name")] or ["(Aucun storyboard)"]

    @property
    def current_option(self) -> str | None:
        return None

    async def async_select_option(self, option: str) -> None:
        for s in self.coordinator.data.get("config", {}).get("storyboards", []):
            if s.get("name") == option:
                await self.coordinator.async_post(f"/api/storyboard/play/{s['id']}")
                return
