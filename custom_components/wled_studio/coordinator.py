"""DataUpdateCoordinator for WLED Studio."""
from __future__ import annotations

from datetime import timedelta
import logging
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)


class WLEDStudioCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Polls WLED Studio REST API for live stats, config, and saved animations."""

    def __init__(self, hass: HomeAssistant, base_url: str) -> None:
        super().__init__(
            hass,
            _LOGGER,
            name=DOMAIN,
            update_interval=timedelta(seconds=5),
        )
        self.base_url = base_url.rstrip("/")
        self.session = async_get_clientsession(hass)

    async def _async_update_data(self) -> dict[str, Any]:
        try:
            async with self.session.get(f"{self.base_url}/api/stats", timeout=5) as r1:
                stats = await r1.json()
            async with self.session.get(f"{self.base_url}/api/config", timeout=5) as r2:
                config = await r2.json()
            async with self.session.get(f"{self.base_url}/api/animations", timeout=5) as r3:
                animations = await r3.json()
            pet: dict[str, Any] = {}
            try:
                async with self.session.get(f"{self.base_url}/api/pet/state", timeout=5) as r4:
                    if r4.status == 200:
                        pet = await r4.json()
            except Exception:
                pet = {}
            return {
                "stats": stats,
                "config": config,
                "animations": animations or [],
                "pet": pet or {},
            }
        except Exception as err:
            raise UpdateFailed(f"Error communicating with WLED Studio: {err}") from err

    async def async_post(self, path: str, payload: dict[str, Any] | None = None) -> None:
        async with self.session.post(f"{self.base_url}{path}", json=payload or {}, timeout=5) as resp:
            resp.raise_for_status()
        await self.async_request_refresh()

    async def async_put(self, path: str, payload: dict[str, Any]) -> None:
        async with self.session.put(f"{self.base_url}{path}", json=payload, timeout=5) as resp:
            resp.raise_for_status()
        await self.async_request_refresh()
