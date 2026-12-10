"""WLED Studio Home Assistant integration."""
from __future__ import annotations

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, ServiceCall

from .const import CONF_URL, DOMAIN, PLATFORMS
from .coordinator import WLEDStudioCoordinator


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up WLED Studio from a config entry."""
    coordinator = WLEDStudioCoordinator(hass, entry.data[CONF_URL])
    await coordinator.async_config_entry_first_refresh()

    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    async def handle_notify(call: ServiceCall) -> None:
        payload = {
            "text": call.data.get("text", "HELLO"),
            "color": call.data.get("color", "#facc15"),
            "duration": int(call.data.get("duration", 8)),
        }
        for coord in hass.data.get(DOMAIN, {}).values():
            await coord.async_post("/api/notify", payload)

    if not hass.services.has_service(DOMAIN, "notify"):
        hass.services.async_register(
            DOMAIN,
            "notify",
            handle_notify,
            schema=vol.Schema(
                {
                    vol.Required("text"): str,
                    vol.Optional("color", default="#facc15"): str,
                    vol.Optional("duration", default=8): int,
                }
            ),
        )

    async def handle_widget(call: ServiceCall) -> None:
        payload = {
            "label": call.data.get("label", ""),
            "value": str(call.data.get("value", "")),
            "color": call.data.get("color", "#34d399"),
            "target": call.data.get("target", "all"),
        }
        for coord in hass.data.get(DOMAIN, {}).values():
            await coord.async_post("/api/widget", payload)

    if not hass.services.has_service(DOMAIN, "widget"):
        hass.services.async_register(
            DOMAIN,
            "widget",
            handle_widget,
            schema=vol.Schema(
                {
                    vol.Optional("label", default=""): str,
                    vol.Required("value"): str,
                    vol.Optional("color", default="#34d399"): str,
                    vol.Optional("target", default="all"): str,
                }
            ),
        )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload a config entry."""
    unload_ok = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unload_ok:
        hass.data[DOMAIN].pop(entry.entry_id, None)
    return unload_ok
