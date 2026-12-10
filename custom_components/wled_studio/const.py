"""Constants for the WLED Studio integration."""

DOMAIN = "wled_studio"
CONF_URL = "url"
DEFAULT_URL = "http://127.0.0.1:8090"

PLATFORMS = ["select", "number", "button", "sensor"]

EFFECT_OPTIONS = [
    "plasma",
    "fire",
    "rainbow",
    "matrix",
    "gradient",
    "solid",
    "strobe",
    "starfield",
    "lavalamp",
    "ocean",
    "confetti",
    "testgrid",
    "audio:bars",
    "audio:mirror",
    "audio:radial",
    "audio:vu",
    "clock",
]
