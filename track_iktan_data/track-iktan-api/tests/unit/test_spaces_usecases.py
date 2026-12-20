from app.application.spaces import NotifySpaceChanged
from app.domain.spaces import INVITE_ALPHABET, new_invite_code, normalize_invite_code
from tests.fakes import FakeMessenger, InMemoryDeviceTokenRepository, InMemoryUserRepository


def test_invite_codes_avoid_ambiguous_characters():
    for _ in range(200):
        code = new_invite_code()
        assert len(code) == 6
        assert set(code) <= set(INVITE_ALPHABET)
        assert not set(code) & set("0O1IL")


def test_normalize_invite_code_accepts_how_people_type_it():
    assert normalize_invite_code(" ab-c 7k9 ") == "ABC7K9"


async def test_notify_skips_sender_and_cleans_invalid_tokens():
    users = InMemoryUserRepository()
    ana = await users.add("ana@example.com", "h")
    beto = await users.add("beto@example.com", "h")
    devices = InMemoryDeviceTokenRepository(users)
    for token, user in (("tel-ana", ana), ("tablet-ana", ana), ("tel-beto", beto)):
        await devices.upsert(token, user.id, "android", ana.created_at)
    messenger = FakeMessenger(invalid={"tablet-ana"})

    sent = await NotifySpaceChanged(devices, messenger).execute(ana.space_id, exclude_token="tel-ana")

    assert messenger.sent == [["tablet-ana"]]  # beto está en otro espacio; tel-ana subió el cambio
    assert sent == 0
    assert "tablet-ana" not in devices.tokens


async def test_notify_without_devices_does_not_call_fcm():
    users = InMemoryUserRepository()
    ana = await users.add("ana@example.com", "h")
    messenger = FakeMessenger()
    assert (
        await NotifySpaceChanged(InMemoryDeviceTokenRepository(users), messenger).execute(ana.space_id) == 0
    )
    assert messenger.sent == []
