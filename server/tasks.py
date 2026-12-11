"""The 19 build tasks: 4 foundations and 15 endpoints. Each one belongs to a building
(router) and a tier.

`order` is the place of the block in the assembled file. Foundations come first (the
endpoints use their schemas, errors and helpers), and /users/me must come before
/users/{user_id}, or "me" is read as an id.
`needs` lists the tasks a team must have built before this one can be claimed.
`solution` is the reference answer; verify.py runs it against every test.
Endpoint starters have no decorator: writing it is part of the task.
"""

TIERS = {
    # tier: (points for the player, soldiers per minute for the building, minutes to finish)
    1: (5, 10, 3),
    2: (10, 15, 4),
    3: (15, 20, 5),
    4: (20, 25, 6),
    5: (25, 30, 6),
}

FOUNDATION_TIER = 2

TASKS = [
    # ============================================================ foundations
    dict(
        id="UF", building="users", tier=FOUNDATION_TIER, order=1, kind="foundation", needs=[],
        title="Users foundation",
        brief="The schemas and errors the users endpoints need. UserIn: name 2 to 32 characters, "
              "password 8 to 128 characters. UserOut: id and name only, never the password. "
              "UserExists keeps the name it gets. Then write the handler for UserExists like the one "
              "for UserNotFound: status 409, code \"user_exists\", detail \"The name aida is taken\".",
        starter='''class UserIn(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=32)]
    password: str        # 8 to 128 characters


class UserOut(BaseModel):
    pass                 # id and name


class Token(BaseModel):
    access_token: str
    token_type: str


class UserNotFound(Exception):
    def __init__(self, user):
        self.user = user


class UserExists(Exception):
    def __init__(self, name):
        pass             # keep the name


@app.exception_handler(UserNotFound)
def user_not_found(request: Request, exc: UserNotFound) -> JSONResponse:
    return JSONResponse(
        status_code=404,
        content={"detail": f"User {exc.user} not found", "code": "user_not_found"},
    )


# the handler for UserExists: 409, code "user_exists"
''',
        solution='''class UserIn(BaseModel):
    name: Annotated[str, Field(min_length=2, max_length=32)]
    password: Annotated[str, Field(min_length=8, max_length=128)]


class UserOut(BaseModel):
    id: int
    name: str


class Token(BaseModel):
    access_token: str
    token_type: str


class UserNotFound(Exception):
    def __init__(self, user):
        self.user = user


class UserExists(Exception):
    def __init__(self, name):
        self.name = name


@app.exception_handler(UserNotFound)
def user_not_found(request: Request, exc: UserNotFound) -> JSONResponse:
    return JSONResponse(
        status_code=404,
        content={"detail": f"User {exc.user} not found", "code": "user_not_found"},
    )


@app.exception_handler(UserExists)
def user_exists(request: Request, exc: UserExists) -> JSONResponse:
    return JSONResponse(
        status_code=409,
        content={"detail": f"The name {exc.name} is taken", "code": "user_exists"},
    )
''',
    ),
    dict(
        id="AF", building="users", tier=FOUNDATION_TIER, order=2, kind="foundation", needs=[],
        title="Auth foundation",
        brief="The login errors and the logged-in user. Write the handler for InvalidToken like the "
              "one for BadCredentials: status 401, code \"invalid_token\", detail \"Invalid or expired "
              "token\", the same WWW-Authenticate header. Then finish get_current_user: read the token "
              "with read_access_token. A bad token (jwt.InvalidTokenError) or a sub that is not a user "
              "name in the database: raise InvalidToken(). Otherwise return the user.",
        starter='''class BadCredentials(Exception):
    pass


class InvalidToken(Exception):
    pass


@app.exception_handler(BadCredentials)
def bad_credentials(request: Request, exc: BadCredentials) -> JSONResponse:
    return JSONResponse(
        status_code=401,
        content={"detail": "Incorrect username or password", "code": "bad_credentials"},
        headers={"WWW-Authenticate": "Bearer"},
    )


# the handler for InvalidToken: 401, code "invalid_token"


def get_current_user(
    token: Annotated[str, Depends(oauth2_scheme)], session: SessionDep
) -> User:
    pass


CurrentUser = Annotated[User, Depends(get_current_user)]
''',
        solution='''class BadCredentials(Exception):
    pass


class InvalidToken(Exception):
    pass


@app.exception_handler(BadCredentials)
def bad_credentials(request: Request, exc: BadCredentials) -> JSONResponse:
    return JSONResponse(
        status_code=401,
        content={"detail": "Incorrect username or password", "code": "bad_credentials"},
        headers={"WWW-Authenticate": "Bearer"},
    )


@app.exception_handler(InvalidToken)
def invalid_token(request: Request, exc: InvalidToken) -> JSONResponse:
    return JSONResponse(
        status_code=401,
        content={"detail": "Invalid or expired token", "code": "invalid_token"},
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    token: Annotated[str, Depends(oauth2_scheme)], session: SessionDep
) -> User:
    try:
        payload = read_access_token(token)
    except jwt.InvalidTokenError:
        raise InvalidToken()
    user = session.scalar(select(User).where(User.name == payload["sub"]))
    if user is None:
        raise InvalidToken()
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
''',
    ),
    dict(
        id="RF", building="rooms", tier=FOUNDATION_TIER, order=3, kind="foundation", needs=[],
        title="Rooms foundation",
        brief="RoomOut: id and title. The handler for RoomNotFound: status 404, code "
              "\"room_not_found\", detail \"Room 5 not found\". get_room_or_404(session, room_id) "
              "returns the room, or raises RoomNotFound(room_id) when there is none.",
        starter='''class RoomOut(BaseModel):
    pass                 # id and title


class RoomNotFound(Exception):
    def __init__(self, room_id):
        self.room_id = room_id


@app.exception_handler(RoomNotFound)
def room_not_found(request: Request, exc: RoomNotFound) -> JSONResponse:
    pass                 # 404, code "room_not_found"


def get_room_or_404(session, room_id: int) -> Room:
    pass
''',
        solution='''class RoomOut(BaseModel):
    id: int
    title: str


class RoomNotFound(Exception):
    def __init__(self, room_id):
        self.room_id = room_id


@app.exception_handler(RoomNotFound)
def room_not_found(request: Request, exc: RoomNotFound) -> JSONResponse:
    return JSONResponse(
        status_code=404,
        content={"detail": f"Room {exc.room_id} not found", "code": "room_not_found"},
    )


def get_room_or_404(session, room_id: int) -> Room:
    room = session.get(Room, room_id)
    if room is None:
        raise RoomNotFound(room_id)
    return room
''',
    ),
    dict(
        id="MF", building="messages", tier=FOUNDATION_TIER, order=4, kind="foundation", needs=["UF", "RF"],
        title="Messages foundation",
        brief="MessageIn: text 1 to 500 characters. MessageOut: add author, a nested UserOut. "
              "The handler for NotYourMessage: status 403, code \"not_your_message\". "
              "get_message_in_room(session, room_id, message_id): first get_room_or_404, then the "
              "message. No such message, or a message of another room: raise MessageNotFound(message_id).",
        starter='''class MessageIn(BaseModel):
    text: str            # 1 to 500 characters


class MessageOut(BaseModel):
    id: int
    room_id: int
    text: str
    pinned: bool
    # author: a nested UserOut


class MessageNotFound(Exception):
    def __init__(self, message_id):
        self.message_id = message_id


class NotYourMessage(Exception):
    def __init__(self, message_id):
        self.message_id = message_id


@app.exception_handler(MessageNotFound)
def message_not_found(request: Request, exc: MessageNotFound) -> JSONResponse:
    return JSONResponse(
        status_code=404,
        content={"detail": f"Message {exc.message_id} not found", "code": "message_not_found"},
    )


# the handler for NotYourMessage: 403, code "not_your_message"


def get_message_in_room(session, room_id: int, message_id: int) -> Message:
    pass
''',
        solution='''class MessageIn(BaseModel):
    text: Annotated[str, Field(min_length=1, max_length=500)]


class MessageOut(BaseModel):
    id: int
    room_id: int
    text: str
    pinned: bool
    author: UserOut


class MessageNotFound(Exception):
    def __init__(self, message_id):
        self.message_id = message_id


class NotYourMessage(Exception):
    def __init__(self, message_id):
        self.message_id = message_id


@app.exception_handler(MessageNotFound)
def message_not_found(request: Request, exc: MessageNotFound) -> JSONResponse:
    return JSONResponse(
        status_code=404,
        content={"detail": f"Message {exc.message_id} not found", "code": "message_not_found"},
    )


@app.exception_handler(NotYourMessage)
def not_your_message(request: Request, exc: NotYourMessage) -> JSONResponse:
    return JSONResponse(
        status_code=403,
        content={"detail": f"Message {exc.message_id} belongs to another user", "code": "not_your_message"},
    )


def get_message_in_room(session, room_id: int, message_id: int) -> Message:
    get_room_or_404(session, room_id)
    message = session.get(Message, message_id)
    if message is None or message.room_id != room_id:
        raise MessageNotFound(message_id)
    return message
''',
    ),
    # ============================================================ users
    dict(
        id="U1", building="users", tier=1, order=10, needs=["UF"],
        title="GET /users",
        brief="Method GET, path /users. users_router already has the prefix /users, so the path in "
              "the decorator is \"\". Status 200, response model: a list of UserOut. "
              "Return every user, ordered by id.",
        starter='''# the decorator goes here
def list_users(session: SessionDep):
    pass
''',
        solution='''@users_router.get("", response_model=list[UserOut])
def list_users(session: SessionDep):
    return session.scalars(select(User).order_by(User.id)).all()
''',
    ),
    dict(
        id="U3", building="users", tier=3, order=11, needs=["UF", "AF"],
        title="GET /users/me",
        brief="Method GET, path /users/me. Status 200, response model UserOut. Return the user who "
              "sent the token: add a CurrentUser parameter. No token or a bad token: 401 "
              "(CurrentUser does that for you).",
        starter='''# the decorator goes here
def read_me():
    pass
''',
        solution='''@users_router.get("/me", response_model=UserOut)
def read_me(user: CurrentUser):
    return user
''',
    ),
    dict(
        id="U2", building="users", tier=2, order=12, needs=["UF"],
        title="GET /users/{user_id}",
        brief="Method GET, path /users/{user_id}. Status 200, response model UserOut. Return one "
              "user. If there is no such user, raise UserNotFound(user_id): its handler answers 404.",
        starter='''# the decorator goes here
def get_user(user_id: int, session: SessionDep):
    pass
''',
        solution='''@users_router.get("/{user_id}", response_model=UserOut)
def get_user(user_id: int, session: SessionDep):
    user = session.get(User, user_id)
    if user is None:
        raise UserNotFound(user_id)
    return user
''',
    ),
    dict(
        id="U4", building="users", tier=4, order=13, needs=["UF"],
        title="POST /users (register)",
        brief="Method POST, path /users. Status 201, response model UserOut. Create a user from "
              "UserIn. Store hash_password(...), never the password. A taken name: raise "
              "UserExists(name), which answers 409.",
        starter='''# the decorator goes here
def create_user(payload: UserIn, session: SessionDep):
    pass
''',
        solution='''@users_router.post("", response_model=UserOut, status_code=201)
def create_user(payload: UserIn, session: SessionDep):
    user = User(name=payload.name, password_hash=hash_password(payload.password))
    session.add(user)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise UserExists(payload.name)
    session.refresh(user)
    return user
''',
    ),
    dict(
        id="U5", building="users", tier=4, order=14, needs=["UF", "AF"],
        title="POST /auth/token (login)",
        brief="Method POST, path /auth/token on auth_router (its prefix is /auth). Status 200, "
              "response model Token. Check the name and password from the form with verify_password. "
              "Wrong name or wrong password: raise BadCredentials() (401, the same answer for both). "
              "Right: return Token with create_access_token(user.name) and token_type \"bearer\".",
        starter='''# the decorator goes here
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()], session: SessionDep):
    pass
''',
        solution='''@auth_router.post("/token", response_model=Token)
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()], session: SessionDep):
    user = session.scalar(select(User).where(User.name == form.username))
    if user is None or not verify_password(form.password, user.password_hash):
        raise BadCredentials()
    return Token(access_token=create_access_token(user.name), token_type="bearer")
''',
    ),
    # ============================================================ rooms
    dict(
        id="R1", building="rooms", tier=1, order=20, needs=["RF"],
        title="GET /rooms",
        brief="Method GET, path /rooms. rooms_router already has the prefix /rooms, so the path in "
              "the decorator is \"\". Status 200, response model: a list of RoomOut. "
              "Return every room, ordered by id.",
        starter='''# the decorator goes here
def list_rooms(session: SessionDep):
    pass
''',
        solution='''@rooms_router.get("", response_model=list[RoomOut])
def list_rooms(session: SessionDep):
    return session.scalars(select(Room).order_by(Room.id)).all()
''',
    ),
    dict(
        id="R5", building="rooms", tier=2, order=21, needs=["RF"],
        title="GET /rooms/search",
        brief="Method GET, path /rooms/search. Status 200, response model: a list of RoomOut. "
              "Query parameters: q (required, 2 to 30 characters) and limit (1 to 20, default 5). "
              "Return rooms whose title contains q, any case, ordered by id, at most limit of them. "
              "A bad q or limit: 422.",
        starter='''# the decorator goes here
def search_rooms(
    session: SessionDep,
    q: str,
    limit: int = 5,
):
    pass
''',
        solution='''@rooms_router.get("/search", response_model=list[RoomOut])
def search_rooms(
    session: SessionDep,
    q: Annotated[str, Query(min_length=2, max_length=30)],
    limit: Annotated[int, Query(ge=1, le=20)] = 5,
):
    stmt = select(Room).where(Room.title.icontains(q)).order_by(Room.id).limit(limit)
    return session.scalars(stmt).all()
''',
    ),
    dict(
        id="R2", building="rooms", tier=2, order=22, needs=["RF"],
        title="POST /rooms",
        brief="First finish RoomIn: title is 1 to 50 characters and extra fields are forbidden "
              "(422). Then the route: method POST, path /rooms, status 201, response model RoomOut. "
              "Create the room and return it.",
        starter='''class RoomIn(BaseModel):
    title: str


# the decorator goes here
def create_room(payload: RoomIn, session: SessionDep):
    pass
''',
        solution='''class RoomIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Annotated[str, Field(min_length=1, max_length=50)]


@rooms_router.post("", response_model=RoomOut, status_code=201)
def create_room(payload: RoomIn, session: SessionDep):
    room = Room(title=payload.title)
    session.add(room)
    session.commit()
    session.refresh(room)
    return room
''',
    ),
    dict(
        id="R3", building="rooms", tier=2, order=23, needs=["RF"],
        title="DELETE /rooms/{room_id}",
        brief="Method DELETE, path /rooms/{room_id}, status 204, no response model. Delete the room "
              "(its messages go with it: the model has cascade). No such room: 404 "
              "(get_room_or_404 does it).",
        starter='''# the decorator goes here
def delete_room(room_id: int, session: SessionDep) -> None:
    pass
''',
        solution='''@rooms_router.delete("/{room_id}", status_code=204)
def delete_room(room_id: int, session: SessionDep) -> None:
    room = get_room_or_404(session, room_id)
    session.delete(room)
    session.commit()
''',
    ),
    dict(
        id="R4", building="rooms", tier=3, order=24, needs=["RF"],
        title="GET /rooms/{room_id}/stats",
        brief="Method GET, path /rooms/{room_id}/stats, status 200, no response model (it returns a "
              "dict). Return {\"room_id\": ..., \"messages\": N, \"pinned\": P}: how many messages the "
              "room has and how many of them are pinned. Count in the database with func.count. "
              "No such room: 404.",
        starter='''# the decorator goes here
def room_stats(room_id: int, session: SessionDep) -> dict:
    pass
''',
        solution='''@rooms_router.get("/{room_id}/stats")
def room_stats(room_id: int, session: SessionDep) -> dict:
    room = get_room_or_404(session, room_id)
    count = select(func.count(Message.id)).where(Message.room_id == room_id)
    return {
        "room_id": room.id,
        "messages": session.scalar(count),
        "pinned": session.scalar(count.where(Message.pinned)),
    }
''',
    ),
    # ============================================================ messages
    dict(
        id="M1", building="messages", tier=1, order=30, needs=["MF"],
        title="GET /rooms/{room_id}/messages",
        brief="Method GET, path /rooms/{room_id}/messages. messages_router already has that prefix, "
              "so the path in the decorator is \"\". Status 200, response model: a list of MessageOut. "
              "Return the messages of this room, ordered by id. MessageOut adds each author.",
        starter='''# the decorator goes here
def list_messages(room_id: int, session: SessionDep):
    pass
''',
        solution='''@messages_router.get("", response_model=list[MessageOut])
def list_messages(room_id: int, session: SessionDep):
    stmt = select(Message).where(Message.room_id == room_id).order_by(Message.id)
    return session.scalars(stmt).all()
''',
    ),
    dict(
        id="M2", building="messages", tier=2, order=31, needs=["MF"],
        title="GET /rooms/{room_id}/messages/latest",
        brief="Method GET, path /rooms/{room_id}/messages/latest. Status 200, response model: a list "
              "of MessageOut. Query parameter limit: 1 to 20, default 3. Return the newest messages "
              "of the room first (highest id first), at most limit. No such room: 404. A bad limit: 422.",
        starter='''# the decorator goes here
def latest_messages(room_id: int, session: SessionDep, limit: int = 3):
    pass
''',
        solution='''@messages_router.get("/latest", response_model=list[MessageOut])
def latest_messages(
    room_id: int, session: SessionDep, limit: Annotated[int, Query(ge=1, le=20)] = 3
):
    get_room_or_404(session, room_id)
    stmt = (
        select(Message).where(Message.room_id == room_id)
        .order_by(Message.id.desc()).limit(limit)
    )
    return session.scalars(stmt).all()
''',
    ),
    dict(
        id="M3", building="messages", tier=3, order=32, needs=["MF"],
        title="GET /rooms/{room_id}/messages/search",
        brief="Method GET, path /rooms/{room_id}/messages/search. Status 200, response model: a list "
              "of MessageOut. Optional query parameters author (a user name) and pinned (true or "
              "false). Return the room's messages that match all the given ones, ordered by id. "
              "Filter by author with a join to Message.author. No such room: 404.",
        starter='''# the decorator goes here
def search_messages(
    room_id: int,
    session: SessionDep,
    author: str | None = None,
    pinned: bool | None = None,
):
    pass
''',
        solution='''@messages_router.get("/search", response_model=list[MessageOut])
def search_messages(
    room_id: int,
    session: SessionDep,
    author: str | None = None,
    pinned: bool | None = None,
):
    get_room_or_404(session, room_id)
    stmt = select(Message).where(Message.room_id == room_id)
    if author is not None:
        stmt = stmt.join(Message.author).where(User.name == author)
    if pinned is not None:
        stmt = stmt.where(Message.pinned == pinned)
    return session.scalars(stmt.order_by(Message.id)).all()
''',
    ),
    dict(
        id="M4", building="messages", tier=5, order=33, needs=["MF", "AF"],
        title="POST /rooms/{room_id}/messages (logged in)",
        brief="Method POST, path /rooms/{room_id}/messages. Status 201, response model MessageOut. "
              "Only a logged-in user may post: add a CurrentUser parameter. The author comes from the "
              "token, never from the body. No such room: 404. No token: 401.",
        starter='''# the decorator goes here
def create_message(room_id: int, payload: MessageIn, session: SessionDep):
    pass
''',
        solution='''@messages_router.post("", response_model=MessageOut, status_code=201)
def create_message(room_id: int, payload: MessageIn, session: SessionDep, user: CurrentUser):
    room = get_room_or_404(session, room_id)
    message = Message(room=room, author=user, text=payload.text)
    session.add(message)
    session.commit()
    session.refresh(message)
    return message
''',
    ),
    dict(
        id="M5", building="messages", tier=5, order=34, needs=["MF", "AF"],
        title="DELETE /rooms/{room_id}/messages/{message_id}",
        brief="Method DELETE, path /rooms/{room_id}/messages/{message_id}, status 204, no response "
              "model. A user may delete only their own message. Order of checks: no token 401, no such "
              "room or message 404 (get_message_in_room), someone else's message: raise "
              "NotYourMessage(message_id) (403).",
        starter='''# the decorator goes here
def delete_message(room_id: int, message_id: int, session: SessionDep, user: CurrentUser) -> None:
    pass
''',
        solution='''@messages_router.delete("/{message_id}", status_code=204)
def delete_message(room_id: int, message_id: int, session: SessionDep, user: CurrentUser) -> None:
    message = get_message_in_room(session, room_id, message_id)
    if message.user_id != user.id:
        raise NotYourMessage(message_id)
    session.delete(message)
    session.commit()
''',
    ),
]

for _t in TASKS:
    _t.setdefault("kind", "endpoint")

TASK_BY_ID = {t["id"]: t for t in TASKS}


def all_needs(tid: str) -> list[str]:
    """Every task that must be built before `tid`, the needs of its needs too."""
    out: list[str] = []
    for n in TASK_BY_ID[tid]["needs"]:
        for m in all_needs(n) + [n]:
            if m not in out:
                out.append(m)
    return out


def building_tasks(building: str) -> list[str]:
    return [t["id"] for t in TASKS if t["building"] == building]
