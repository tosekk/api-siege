"""Tests for the 15 build tasks.

Name pattern: test_<TASK>_<n>_<what>. Tests with n = 1 or 2 are visible: the student's
Run button runs them in the browser and the student can read them. The rest are hidden
and run only on the referee. Each test gets a fresh app with an empty database.

`t` helpers (see runner.py): t.c is an httpx AsyncClient, t.add_user / t.add_room /
t.add_message write straight to the database, t.auth(name) gives a Bearer header,
t.scalar(stmt) runs a query, t.User / t.Room / t.Message / t.select / t.func are the
names from the team file, t.ns["Name"] is any other name, t.app is the team app and
t.session() opens a database session.

Foundation tests (UF, AF, RF, MF) add a small /probe route to the app to see an error
handler or a schema at work, and call the helpers directly.
"""


# ---------------------------------------------------------------- UF users foundation
async def test_UF_1_user_schemas(t):
    from pydantic import ValidationError
    UserIn, UserOut = t.ns["UserIn"], t.ns["UserOut"]
    assert UserIn(name="aida", password="secret123").name == "aida"
    try:
        UserIn(name="aida", password="1234567")
        raise AssertionError("a 7-character password must be refused")
    except ValidationError:
        pass
    assert set(UserOut.model_fields) == {"id", "name"}, f"UserOut fields: {sorted(UserOut.model_fields)}"


async def test_UF_2_user_exists_is_409(t):
    UserExists = t.ns["UserExists"]

    @t.app.get("/probe")
    def probe():
        raise UserExists("aida")

    r = await t.c.get("/probe")
    assert r.status_code == 409, r.status_code
    assert r.json()["code"] == "user_exists", r.json()


async def test_UF_3_user_not_found_is_404(t):
    UserNotFound = t.ns["UserNotFound"]

    @t.app.get("/probe")
    def probe():
        raise UserNotFound(7)

    r = await t.c.get("/probe")
    assert r.status_code == 404 and r.json()["code"] == "user_not_found", (r.status_code, r.text)


async def test_UF_4_name_and_password_bounds(t):
    from pydantic import ValidationError
    UserIn = t.ns["UserIn"]
    UserIn(name="ab", password="x" * 8)
    UserIn(name="a" * 32, password="x" * 128)
    for bad in ({"name": "a", "password": "x" * 8}, {"name": "a" * 33, "password": "x" * 8},
                {"name": "ab", "password": "x" * 129}):
        try:
            UserIn(**bad)
            raise AssertionError(f"UserIn must refuse {bad['name'][:5]}.../{len(bad['password'])} characters")
        except ValidationError:
            pass


async def test_UF_5_user_out_hides_hash(t):
    UserOut, User = t.ns["UserOut"], t.ns["User"]

    @t.app.get("/probe", response_model=UserOut)
    def probe():
        return User(id=3, name="aida", password_hash="h")

    r = await t.c.get("/probe")
    assert r.status_code == 200 and r.json() == {"id": 3, "name": "aida"}, (r.status_code, r.text)


async def test_UF_6_token_schema(t):
    tok = t.ns["Token"](access_token="abc", token_type="bearer")
    assert tok.model_dump() == {"access_token": "abc", "token_type": "bearer"}, tok.model_dump()


async def test_UF_7_user_exists_keeps_name(t):
    assert t.ns["UserExists"]("bota").name == "bota", "UserExists must keep the name"


# ---------------------------------------------------------------- AF auth foundation
async def test_AF_1_current_user_from_token(t):
    CurrentUser = t.ns["CurrentUser"]

    @t.app.get("/probe")
    def probe(user: CurrentUser):
        return {"name": user.name}

    t.add_user("aida")
    r = await t.c.get("/probe", headers=t.auth("aida"))
    assert r.status_code == 200 and r.json() == {"name": "aida"}, (r.status_code, r.text)


async def test_AF_2_bad_token_is_invalid_token(t):
    CurrentUser = t.ns["CurrentUser"]

    @t.app.get("/probe")
    def probe(user: CurrentUser):
        return {"name": user.name}

    r = await t.c.get("/probe", headers={"Authorization": "Bearer abc.def.ghi"})
    assert r.status_code == 401, r.status_code
    assert r.json()["code"] == "invalid_token", r.json()


async def test_AF_3_unknown_user_is_invalid_token(t):
    CurrentUser = t.ns["CurrentUser"]

    @t.app.get("/probe")
    def probe(user: CurrentUser):
        return {"name": user.name}

    r = await t.c.get("/probe", headers=t.auth("ghost"))
    assert r.status_code == 401 and r.json()["code"] == "invalid_token", (r.status_code, r.text)


async def test_AF_4_invalid_token_header(t):
    InvalidToken = t.ns["InvalidToken"]

    @t.app.get("/probe")
    def probe():
        raise InvalidToken()

    r = await t.c.get("/probe")
    assert r.status_code == 401, r.status_code
    assert r.headers.get("www-authenticate") == "Bearer", dict(r.headers)


async def test_AF_5_bad_credentials_401(t):
    BadCredentials = t.ns["BadCredentials"]

    @t.app.get("/probe")
    def probe():
        raise BadCredentials()

    r = await t.c.get("/probe")
    assert r.status_code == 401 and r.json()["code"] == "bad_credentials", (r.status_code, r.text)


async def test_AF_6_expired_token(t):
    CurrentUser = t.ns["CurrentUser"]

    @t.app.get("/probe")
    def probe(user: CurrentUser):
        return {"name": user.name}

    t.add_user("aida")
    old = t.ns["create_access_token"]("aida", minutes=-1)
    r = await t.c.get("/probe", headers={"Authorization": "Bearer " + old})
    assert r.status_code == 401 and r.json()["code"] == "invalid_token", (r.status_code, r.text)


# ---------------------------------------------------------------- RF rooms foundation
async def test_RF_1_room_not_found_is_404(t):
    RoomNotFound = t.ns["RoomNotFound"]

    @t.app.get("/probe")
    def probe():
        raise RoomNotFound(5)

    r = await t.c.get("/probe")
    assert r.status_code == 404, r.status_code
    assert r.json()["code"] == "room_not_found", r.json()


async def test_RF_2_get_room_or_404(t):
    rid = t.add_room("general")
    with t.session() as s:
        assert t.ns["get_room_or_404"](s, rid).title == "general"
        try:
            t.ns["get_room_or_404"](s, 99)
            raise AssertionError("room 99 does not exist: get_room_or_404 must raise RoomNotFound")
        except t.ns["RoomNotFound"]:
            pass


async def test_RF_3_room_out(t):
    RoomOut, Room = t.ns["RoomOut"], t.ns["Room"]
    assert set(RoomOut.model_fields) == {"id", "title"}, f"RoomOut fields: {sorted(RoomOut.model_fields)}"

    @t.app.get("/probe", response_model=RoomOut)
    def probe():
        return Room(id=4, title="backend")

    r = await t.c.get("/probe")
    assert r.status_code == 200 and r.json() == {"id": 4, "title": "backend"}, (r.status_code, r.text)


async def test_RF_4_error_keeps_room_id(t):
    with t.session() as s:
        try:
            t.ns["get_room_or_404"](s, 12)
            raise AssertionError("room 12 does not exist")
        except t.ns["RoomNotFound"] as e:
            assert e.room_id == 12, "RoomNotFound(room_id) must keep the id"


async def test_RF_5_returns_the_right_room(t):
    t.add_room("a")
    b = t.add_room("b")
    with t.session() as s:
        room = t.ns["get_room_or_404"](s, b)
        assert room is not None and room.id == b, "get_room_or_404 must return the room"


# ---------------------------------------------------------------- MF messages foundation
async def test_MF_1_message_out_with_author(t):
    MessageOut, Message = t.ns["MessageOut"], t.ns["Message"]
    uid = t.add_user("aida")
    rid = t.add_room("general")
    mid = t.add_message(rid, uid, "hi")

    SessionDep = t.ns["SessionDep"]

    @t.app.get("/probe", response_model=MessageOut)
    def probe(session: SessionDep):
        return session.get(Message, mid)

    r = await t.c.get("/probe")
    assert r.status_code == 200, (r.status_code, r.text)
    assert r.json() == {"id": mid, "room_id": rid, "text": "hi", "pinned": False,
                        "author": {"id": uid, "name": "aida"}}, r.json()


async def test_MF_2_not_your_message_is_403(t):
    NotYourMessage = t.ns["NotYourMessage"]

    @t.app.get("/probe")
    def probe():
        raise NotYourMessage(3)

    r = await t.c.get("/probe")
    assert r.status_code == 403, r.status_code
    assert r.json()["code"] == "not_your_message", r.json()


async def test_MF_3_message_not_found_is_404(t):
    MessageNotFound = t.ns["MessageNotFound"]

    @t.app.get("/probe")
    def probe():
        raise MessageNotFound(8)

    r = await t.c.get("/probe")
    assert r.status_code == 404 and r.json()["code"] == "message_not_found", (r.status_code, r.text)


async def test_MF_4_message_in_bounds(t):
    from pydantic import ValidationError
    MessageIn = t.ns["MessageIn"]
    MessageIn(text="x")
    MessageIn(text="x" * 500)
    for bad in ("", "x" * 501):
        try:
            MessageIn(text=bad)
            raise AssertionError(f"MessageIn must refuse a text of {len(bad)} characters")
        except ValidationError:
            pass


async def test_MF_5_get_message_in_room(t):
    uid = t.add_user("aida")
    a = t.add_room("a")
    b = t.add_room("b")
    mid = t.add_message(a, uid, "in a")
    find = t.ns["get_message_in_room"]
    with t.session() as s:
        assert find(s, a, mid).text == "in a"
        for room_id, message_id, err in ((b, mid, "MessageNotFound"), (a, 99, "MessageNotFound"),
                                         (77, mid, "RoomNotFound")):
            try:
                find(s, room_id, message_id)
                raise AssertionError(f"get_message_in_room(session, {room_id}, {message_id}) must raise {err}")
            except t.ns[err]:
                pass


async def test_MF_6_message_out_fields(t):
    fields = set(t.ns["MessageOut"].model_fields)
    assert fields == {"id", "room_id", "text", "pinned", "author"}, f"MessageOut fields: {sorted(fields)}"


# ---------------------------------------------------------------- U1 GET /users
async def test_U1_1_lists_users_in_id_order(t):
    t.add_user("bota")
    t.add_user("aida")
    r = await t.c.get("/users")
    assert r.status_code == 200, r.status_code
    assert r.json() == [{"id": 1, "name": "bota"}, {"id": 2, "name": "aida"}], r.json()


async def test_U1_2_empty_list(t):
    r = await t.c.get("/users")
    assert r.status_code == 200 and r.json() == [], (r.status_code, r.json())


async def test_U1_3_no_password_hash_in_answer(t):
    t.add_user("aida")
    r = await t.c.get("/users")
    assert "password_hash" not in r.text, "the hash leaked"


# ---------------------------------------------------------------- U2 GET /users/{id}
async def test_U2_1_finds_user(t):
    t.add_user("aida")
    uid = t.add_user("bota")
    r = await t.c.get(f"/users/{uid}")
    assert r.status_code == 200 and r.json() == {"id": uid, "name": "bota"}, (r.status_code, r.json())


async def test_U2_2_missing_user_is_404(t):
    r = await t.c.get("/users/42")
    assert r.status_code == 404, r.status_code
    assert r.json()["code"] == "user_not_found", r.json()


async def test_U2_3_text_id_is_422(t):
    r = await t.c.get("/users/abc")
    assert r.status_code == 422, r.status_code


# ---------------------------------------------------------------- U3 GET /users/me
async def test_U3_1_me_with_token(t):
    t.add_user("aida")
    uid = t.add_user("bota")
    r = await t.c.get("/users/me", headers=t.auth("bota"))
    assert r.status_code == 200 and r.json() == {"id": uid, "name": "bota"}, (r.status_code, r.json())


async def test_U3_2_me_without_token_is_401(t):
    r = await t.c.get("/users/me")
    assert r.status_code == 401, r.status_code


async def test_U3_3_bad_token_is_401(t):
    t.add_user("aida")
    r = await t.c.get("/users/me", headers={"Authorization": "Bearer abc.def.ghi"})
    assert r.status_code == 401, r.status_code


async def test_U3_4_token_of_deleted_user_is_401(t):
    r = await t.c.get("/users/me", headers=t.auth("ghost"))
    assert r.status_code == 401, r.status_code


# ---------------------------------------------------------------- U4 POST /users
async def test_U4_1_register_201(t):
    r = await t.c.post("/users", json={"name": "aida", "password": "secret123"})
    assert r.status_code == 201, r.status_code
    assert r.json() == {"id": 1, "name": "aida"}, r.json()


async def test_U4_2_taken_name_409(t):
    t.add_user("aida")
    r = await t.c.post("/users", json={"name": "aida", "password": "secret123"})
    assert r.status_code == 409, r.status_code
    assert r.json()["code"] == "user_exists", r.json()


async def test_U4_3_password_is_hashed(t):
    await t.c.post("/users", json={"name": "aida", "password": "secret123"})
    stored = t.scalar(t.select(t.User.password_hash))
    assert stored and stored != "secret123", "the password is stored as plain text"
    assert t.ns["verify_password"]("secret123", stored), "the stored value is not hash_password(...)"


async def test_U4_4_short_password_422(t):
    r = await t.c.post("/users", json={"name": "aida", "password": "123"})
    assert r.status_code == 422, r.status_code


async def test_U4_5_second_user_still_works_after_409(t):
    t.add_user("aida")
    await t.c.post("/users", json={"name": "aida", "password": "secret123"})
    r = await t.c.post("/users", json={"name": "bota", "password": "secret123"})
    assert r.status_code == 201, r.status_code


# ---------------------------------------------------------------- U5 POST /auth/token
async def test_U5_1_login_gives_token(t):
    t.add_user("aida", "secret123")
    r = await t.c.post("/auth/token", data={"username": "aida", "password": "secret123"})
    assert r.status_code == 200, r.status_code
    body = r.json()
    assert body["token_type"] == "bearer", body
    assert t.ns["read_access_token"](body["access_token"])["sub"] == "aida", "sub must be the user name"


async def test_U5_2_wrong_password_401(t):
    t.add_user("aida", "secret123")
    r = await t.c.post("/auth/token", data={"username": "aida", "password": "nope-nope"})
    assert r.status_code == 401, r.status_code
    assert r.json()["code"] == "bad_credentials", r.json()


async def test_U5_3_unknown_user_same_401(t):
    r = await t.c.post("/auth/token", data={"username": "ghost", "password": "secret123"})
    assert r.status_code == 401 and r.json()["code"] == "bad_credentials", (r.status_code, r.json())


async def test_U5_4_json_body_is_422(t):
    t.add_user("aida", "secret123")
    r = await t.c.post("/auth/token", json={"username": "aida", "password": "secret123"})
    assert r.status_code == 422, r.status_code


# ---------------------------------------------------------------- R1 GET /rooms
async def test_R1_1_lists_rooms_in_id_order(t):
    t.add_room("general")
    t.add_room("backend")
    r = await t.c.get("/rooms")
    assert r.status_code == 200, r.status_code
    assert r.json() == [{"id": 1, "title": "general"}, {"id": 2, "title": "backend"}], r.json()


async def test_R1_2_empty_list(t):
    r = await t.c.get("/rooms")
    assert r.status_code == 200 and r.json() == [], (r.status_code, r.json())


# ---------------------------------------------------------------- R2 POST /rooms
async def test_R2_1_create_room_201(t):
    r = await t.c.post("/rooms", json={"title": "general"})
    assert r.status_code == 201, r.status_code
    assert r.json() == {"id": 1, "title": "general"}, r.json()


async def test_R2_2_empty_title_422(t):
    r = await t.c.post("/rooms", json={"title": ""})
    assert r.status_code == 422, r.status_code


async def test_R2_3_long_title_422(t):
    r = await t.c.post("/rooms", json={"title": "x" * 51})
    assert r.status_code == 422, r.status_code
    r = await t.c.post("/rooms", json={"title": "x" * 50})
    assert r.status_code == 201, "50 characters must still be allowed"


async def test_R2_4_extra_field_422(t):
    r = await t.c.post("/rooms", json={"title": "general", "owner": "aida"})
    assert r.status_code == 422, r.status_code


async def test_R2_5_room_is_saved(t):
    await t.c.post("/rooms", json={"title": "general"})
    assert t.scalar(t.select(t.func.count(t.Room.id))) == 1, "the room is not in the database"


# ---------------------------------------------------------------- R3 DELETE /rooms/{id}
async def test_R3_1_delete_room_204(t):
    rid = t.add_room("general")
    r = await t.c.delete(f"/rooms/{rid}")
    assert r.status_code == 204, r.status_code
    assert t.scalar(t.select(t.func.count(t.Room.id))) == 0, "the room is still there"


async def test_R3_2_missing_room_404(t):
    r = await t.c.delete("/rooms/7")
    assert r.status_code == 404 and r.json()["code"] == "room_not_found", (r.status_code, r.text)


async def test_R3_3_messages_go_with_room(t):
    uid = t.add_user("aida")
    rid = t.add_room("general")
    t.add_message(rid, uid, "hi")
    t.add_message(rid, uid, "bye")
    await t.c.delete(f"/rooms/{rid}")
    assert t.scalar(t.select(t.func.count(t.Message.id))) == 0, "the messages are still there"


async def test_R3_4_other_rooms_stay(t):
    a = t.add_room("a")
    t.add_room("b")
    await t.c.delete(f"/rooms/{a}")
    assert t.scalar(t.select(t.func.count(t.Room.id))) == 1


# ---------------------------------------------------------------- R4 GET /rooms/{id}/stats
async def test_R4_1_counts(t):
    uid = t.add_user("aida")
    rid = t.add_room("general")
    t.add_message(rid, uid, "a")
    t.add_message(rid, uid, "b", pinned=True)
    t.add_message(rid, uid, "c")
    r = await t.c.get(f"/rooms/{rid}/stats")
    assert r.status_code == 200, r.status_code
    assert r.json() == {"room_id": rid, "messages": 3, "pinned": 1}, r.json()


async def test_R4_2_missing_room_404(t):
    r = await t.c.get("/rooms/5/stats")
    assert r.status_code == 404, r.status_code


async def test_R4_3_empty_room_zeros(t):
    rid = t.add_room("quiet")
    r = await t.c.get(f"/rooms/{rid}/stats")
    assert r.json() == {"room_id": rid, "messages": 0, "pinned": 0}, r.json()


async def test_R4_4_only_this_room(t):
    uid = t.add_user("aida")
    a = t.add_room("a")
    b = t.add_room("b")
    t.add_message(a, uid, "x", pinned=True)
    t.add_message(b, uid, "y", pinned=True)
    t.add_message(b, uid, "z")
    r = await t.c.get(f"/rooms/{b}/stats")
    assert r.json() == {"room_id": b, "messages": 2, "pinned": 1}, r.json()


# ---------------------------------------------------------------- R5 GET /rooms/search
async def test_R5_1_finds_by_part_of_title(t):
    t.add_room("Backend help")
    t.add_room("general")
    t.add_room("backend memes")
    r = await t.c.get("/rooms/search", params={"q": "back"})
    assert r.status_code == 200, r.status_code
    assert [x["title"] for x in r.json()] == ["Backend help", "backend memes"], r.json()


async def test_R5_2_short_q_422(t):
    r = await t.c.get("/rooms/search", params={"q": "b"})
    assert r.status_code == 422, r.status_code


async def test_R5_3_default_limit_5(t):
    for i in range(8):
        t.add_room(f"room {i}")
    r = await t.c.get("/rooms/search", params={"q": "room"})
    assert [x["id"] for x in r.json()] == [1, 2, 3, 4, 5], r.json()


async def test_R5_4_limit_bounds(t):
    t.add_room("room")
    assert (await t.c.get("/rooms/search", params={"q": "ro", "limit": 0})).status_code == 422
    assert (await t.c.get("/rooms/search", params={"q": "ro", "limit": 21})).status_code == 422
    r = await t.c.get("/rooms/search", params={"q": "ro", "limit": 20})
    assert r.status_code == 200, r.status_code


async def test_R5_5_missing_q_422(t):
    r = await t.c.get("/rooms/search")
    assert r.status_code == 422, r.status_code


async def test_R5_6_limit_cuts(t):
    for i in range(4):
        t.add_room(f"chat {i}")
    r = await t.c.get("/rooms/search", params={"q": "chat", "limit": 2})
    assert [x["id"] for x in r.json()] == [1, 2], r.json()


# ---------------------------------------------------------------- M1 GET messages
async def test_M1_1_lists_room_messages(t):
    uid = t.add_user("aida")
    rid = t.add_room("general")
    t.add_message(rid, uid, "hi")
    t.add_message(rid, uid, "how are you", pinned=True)
    r = await t.c.get(f"/rooms/{rid}/messages")
    assert r.status_code == 200, r.status_code
    assert [m["text"] for m in r.json()] == ["hi", "how are you"], r.json()
    assert r.json()[0]["author"] == {"id": uid, "name": "aida"}, r.json()[0]


async def test_M1_2_other_rooms_not_included(t):
    uid = t.add_user("aida")
    a = t.add_room("a")
    b = t.add_room("b")
    t.add_message(a, uid, "in a")
    t.add_message(b, uid, "in b")
    r = await t.c.get(f"/rooms/{b}/messages")
    assert [m["text"] for m in r.json()] == ["in b"], r.json()


async def test_M1_3_id_order(t):
    uid = t.add_user("aida")
    rid = t.add_room("a")
    other = t.add_room("b")
    t.add_message(rid, uid, "1")
    t.add_message(other, uid, "x")
    t.add_message(rid, uid, "2")
    r = await t.c.get(f"/rooms/{rid}/messages")
    ids = [m["id"] for m in r.json()]
    assert ids == sorted(ids) and len(ids) == 2, ids


# ---------------------------------------------------------------- M2 latest
async def test_M2_1_newest_first_default_3(t):
    uid = t.add_user("aida")
    rid = t.add_room("general")
    for i in range(5):
        t.add_message(rid, uid, f"m{i}")
    r = await t.c.get(f"/rooms/{rid}/messages/latest")
    assert r.status_code == 200, r.status_code
    assert [m["text"] for m in r.json()] == ["m4", "m3", "m2"], r.json()


async def test_M2_2_bad_limit_422(t):
    rid = t.add_room("general")
    r = await t.c.get(f"/rooms/{rid}/messages/latest", params={"limit": 0})
    assert r.status_code == 422, r.status_code


async def test_M2_3_missing_room_404(t):
    r = await t.c.get("/rooms/9/messages/latest")
    assert r.status_code == 404, r.status_code


async def test_M2_4_limit_and_room_filter(t):
    uid = t.add_user("aida")
    a = t.add_room("a")
    b = t.add_room("b")
    t.add_message(a, uid, "a1")
    t.add_message(b, uid, "b1")
    t.add_message(a, uid, "a2")
    t.add_message(b, uid, "b2")
    r = await t.c.get(f"/rooms/{a}/messages/latest", params={"limit": 20})
    assert [m["text"] for m in r.json()] == ["a2", "a1"], r.json()
    assert (await t.c.get(f"/rooms/{a}/messages/latest", params={"limit": 21})).status_code == 422


# ---------------------------------------------------------------- M3 search
async def test_M3_1_by_author(t):
    a = t.add_user("aida")
    b = t.add_user("bota")
    rid = t.add_room("general")
    t.add_message(rid, a, "one")
    t.add_message(rid, b, "two")
    t.add_message(rid, a, "three")
    r = await t.c.get(f"/rooms/{rid}/messages/search", params={"author": "aida"})
    assert r.status_code == 200, r.status_code
    assert [m["text"] for m in r.json()] == ["one", "three"], r.json()


async def test_M3_2_by_pinned(t):
    a = t.add_user("aida")
    rid = t.add_room("general")
    t.add_message(rid, a, "one", pinned=True)
    t.add_message(rid, a, "two")
    r = await t.c.get(f"/rooms/{rid}/messages/search", params={"pinned": "true"})
    assert [m["text"] for m in r.json()] == ["one"], r.json()


async def test_M3_3_both_filters(t):
    a = t.add_user("aida")
    b = t.add_user("bota")
    rid = t.add_room("general")
    t.add_message(rid, a, "a-pin", pinned=True)
    t.add_message(rid, b, "b-pin", pinned=True)
    t.add_message(rid, a, "a-plain")
    r = await t.c.get(f"/rooms/{rid}/messages/search", params={"author": "aida", "pinned": "false"})
    assert [m["text"] for m in r.json()] == ["a-plain"], r.json()


async def test_M3_4_no_filters_all_of_room(t):
    a = t.add_user("aida")
    rid = t.add_room("general")
    other = t.add_room("other")
    t.add_message(rid, a, "x")
    t.add_message(other, a, "y")
    t.add_message(rid, a, "z")
    r = await t.c.get(f"/rooms/{rid}/messages/search")
    assert [m["text"] for m in r.json()] == ["x", "z"], r.json()


async def test_M3_5_missing_room_404(t):
    r = await t.c.get("/rooms/3/messages/search")
    assert r.status_code == 404, r.status_code


async def test_M3_6_unknown_author_empty(t):
    a = t.add_user("aida")
    rid = t.add_room("general")
    t.add_message(rid, a, "x")
    r = await t.c.get(f"/rooms/{rid}/messages/search", params={"author": "ghost"})
    assert r.status_code == 200 and r.json() == [], (r.status_code, r.json())


# ---------------------------------------------------------------- M4 POST message
async def test_M4_1_post_with_token(t):
    uid = t.add_user("aida")
    rid = t.add_room("general")
    r = await t.c.post(f"/rooms/{rid}/messages", json={"text": "hello"}, headers=t.auth("aida"))
    assert r.status_code == 201, r.status_code
    body = r.json()
    assert body["text"] == "hello" and body["room_id"] == rid, body
    assert body["author"] == {"id": uid, "name": "aida"}, body


async def test_M4_2_no_token_401(t):
    rid = t.add_room("general")
    r = await t.c.post(f"/rooms/{rid}/messages", json={"text": "hello"})
    assert r.status_code == 401, r.status_code


async def test_M4_3_author_from_token_not_body(t):
    t.add_user("aida")
    bota = t.add_user("bota")
    rid = t.add_room("general")
    r = await t.c.post(
        f"/rooms/{rid}/messages", json={"text": "hi", "author": "aida", "user_id": 1},
        headers=t.auth("bota"),
    )
    assert r.status_code == 201, r.status_code
    assert r.json()["author"]["id"] == bota, r.json()


async def test_M4_4_missing_room_404(t):
    t.add_user("aida")
    r = await t.c.post("/rooms/8/messages", json={"text": "hello"}, headers=t.auth("aida"))
    assert r.status_code == 404, r.status_code


async def test_M4_5_saved_in_db(t):
    t.add_user("aida")
    rid = t.add_room("general")
    await t.c.post(f"/rooms/{rid}/messages", json={"text": "hello"}, headers=t.auth("aida"))
    assert t.scalar(t.select(t.func.count(t.Message.id))) == 1


async def test_M4_6_empty_text_422(t):
    t.add_user("aida")
    rid = t.add_room("general")
    r = await t.c.post(f"/rooms/{rid}/messages", json={"text": ""}, headers=t.auth("aida"))
    assert r.status_code == 422, r.status_code


# ---------------------------------------------------------------- M5 DELETE message
async def test_M5_1_delete_own_204(t):
    uid = t.add_user("aida")
    rid = t.add_room("general")
    mid = t.add_message(rid, uid, "oops")
    r = await t.c.delete(f"/rooms/{rid}/messages/{mid}", headers=t.auth("aida"))
    assert r.status_code == 204, r.status_code
    assert t.scalar(t.select(t.func.count(t.Message.id))) == 0, "the message is still there"


async def test_M5_2_someone_elses_403(t):
    uid = t.add_user("aida")
    t.add_user("bota")
    rid = t.add_room("general")
    mid = t.add_message(rid, uid, "mine")
    r = await t.c.delete(f"/rooms/{rid}/messages/{mid}", headers=t.auth("bota"))
    assert r.status_code == 403, r.status_code
    assert t.scalar(t.select(t.func.count(t.Message.id))) == 1, "the message was deleted anyway"


async def test_M5_3_no_token_401(t):
    uid = t.add_user("aida")
    rid = t.add_room("general")
    mid = t.add_message(rid, uid, "mine")
    r = await t.c.delete(f"/rooms/{rid}/messages/{mid}")
    assert r.status_code == 401, r.status_code


async def test_M5_4_missing_message_404(t):
    t.add_user("aida")
    rid = t.add_room("general")
    r = await t.c.delete(f"/rooms/{rid}/messages/99", headers=t.auth("aida"))
    assert r.status_code == 404, r.status_code


async def test_M5_5_message_of_other_room_404(t):
    uid = t.add_user("aida")
    a = t.add_room("a")
    b = t.add_room("b")
    mid = t.add_message(a, uid, "in a")
    r = await t.c.delete(f"/rooms/{b}/messages/{mid}", headers=t.auth("aida"))
    assert r.status_code == 404, r.status_code


async def test_M5_6_403_body_code(t):
    uid = t.add_user("aida")
    t.add_user("bota")
    rid = t.add_room("general")
    mid = t.add_message(rid, uid, "mine")
    r = await t.c.delete(f"/rooms/{rid}/messages/{mid}", headers=t.auth("bota"))
    assert r.json().get("code") == "not_your_message", r.json()
