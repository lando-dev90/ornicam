"""Log in to Blink with saved tokens.

Unattended runs only refresh the saved token. They never fall back to a password
login, which would trigger a new 2FA code. That is why this module does not call
blinkpy's own startup(), and why the password is not stored anywhere.
"""

from typing import Any

import aiohttp
from blinkpy import api
from blinkpy.auth import Auth
from blinkpy.blinkpy import Blink

from birdcam.db import Database
from birdcam.retry import retry

MAX_AUTH_FAILURES = 3
STATE_KEYS = (
    "token",
    "expires_in",
    "expiration_date",
    "refresh_token",
    "host",
    "region_id",
    "client_id",
    "account_id",
    "user_id",
    "hardware_id",
)


class BlinkAuthError(Exception):
    """Logging in to Blink failed."""


def exportable_state(auth: Auth) -> dict[str, Any]:
    """Return the state to save, without the username and password."""
    return {key: auth.login_attributes.get(key) for key in STATE_KEYS}


async def login_with_saved_state(
    db: Database, account_id: str, session: aiohttp.ClientSession
) -> Blink:
    """Refresh the saved token, save the new one, and return a usable Blink object."""
    account = await db.get_account(account_id)
    state = await db.load_auth_state(account_id)
    if account is None or state is None:
        raise BlinkAuthError("No saved login. Run bootstrap_auth.py locally.")
    if account["auth_status"] == "needs_login":
        raise BlinkAuthError("New login needed. Run bootstrap_auth.py locally.")

    blink = Blink(session=session)
    blink.auth = Auth(state, no_prompt=True, session=session)

    async def refresh() -> dict[str, Any] | None:
        return await api.oauth_refresh_token(
            blink.auth, blink.auth.refresh_token, blink.auth.hardware_id
        )

    try:
        tokens = await retry(refresh, aiohttp.ClientConnectionError, TimeoutError)
    except (aiohttp.ClientConnectionError, TimeoutError) as error:
        # Not a refused login, so it must not count towards needs_login.
        raise BlinkAuthError(f"Could not reach Blink: {type(error).__name__}") from None
    except (aiohttp.ClientError, ValueError):
        tokens = None
    if not tokens or not tokens.get("access_token") or not tokens.get("refresh_token"):
        failures = account["auth_failures"] + 1
        status = "needs_login" if failures >= MAX_AUTH_FAILURES else "ok"
        await db.upsert_account(account_id, auth_failures=failures, auth_status=status)
        raise BlinkAuthError(
            f"Blink did not refresh the token (failure {failures} of "
            f"{MAX_AUTH_FAILURES})."
        )

    await blink.auth._process_token_data(tokens)
    # Save before doing anything else: the old refresh token may no longer work.
    await db.save_auth_state(account_id, exportable_state(blink.auth))
    await db.upsert_account(account_id, auth_failures=0, auth_status="ok")
    blink.setup_urls()
    return blink
