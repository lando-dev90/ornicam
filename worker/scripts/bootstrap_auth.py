"""Log in to Blink once, with 2FA, and save the tokens in Supabase.

Run locally: uv run scripts/bootstrap_auth.py --account home
The username and password are only used for this login and are not saved.
"""

import argparse
import asyncio
import getpass
import sys

import aiohttp
from blinkpy.auth import Auth, BlinkTwoFARequiredError, LoginError

from birdcam.auth_state import exportable_state
from birdcam.config import Config, ConfigError, load_config
from birdcam.db import Database, DatabaseError


async def bootstrap(config: Config, account_id: str) -> None:
    async with aiohttp.ClientSession() as session:
        db = Database(config, session)
        # Check the database first, so a wrong key doesn't waste a 2FA code.
        await db.get_account(account_id)

        login = {
            "username": input("Blink email: ").strip(),
            "password": getpass.getpass("Blink password (hidden): "),
        }
        # Keep the same device identity when logging in again.
        previous = await db.load_auth_state(account_id)
        if previous and previous.get("hardware_id"):
            login["hardware_id"] = previous["hardware_id"]

        auth = Auth(login, no_prompt=True, session=session)
        try:
            await auth.startup()
        except BlinkTwoFARequiredError:
            code = input("2FA code from Blink: ").strip()
            if not await auth.complete_2fa_login(code):
                sys.exit("Blink did not accept the code. Run the script again.")

        state = exportable_state(auth)
        missing = [
            key
            for key in ("token", "refresh_token", "account_id", "region_id")
            if not state[key]
        ]
        if missing:
            sys.exit(f"Login incomplete, missing: {', '.join(missing)}")

        await db.upsert_account(account_id, auth_status="ok", auth_failures=0)
        await db.save_auth_state(account_id, state)
        print(f"Saved the login for '{account_id}'.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--account", required=True)
    args = parser.parse_args()
    try:
        config = load_config()
        config.select(args.account)
        asyncio.run(bootstrap(config, args.account))
    except LoginError:
        sys.exit("Blink refused the login. Check your email and password.")
    except (ConfigError, DatabaseError) as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
