"""Try again after a temporary problem."""

import asyncio
from collections.abc import Awaitable, Callable

ATTEMPTS = 3
DELAY_S = 2.0


async def retry[T](action: Callable[[], Awaitable[T]], *errors: type[Exception]) -> T:
    """Run the action until it works. The last error is raised."""
    for attempt in range(1, ATTEMPTS):
        try:
            return await action()
        except errors:
            await asyncio.sleep(DELAY_S**attempt if DELAY_S else 0)
    return await action()
