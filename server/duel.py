"""Short questions for hero duels on the roads (first to 3 right answers, 15 s each).

Separate from the Exam tower bank (quiz.py). Five options each; `answer` is the index of the
right option. Only what ПО 25-K was taught: routes, 404/422, PATCH, query params, the
database, register/login, 401/403. No WebSocket.

Every question has `check`: code that verify.py runs. It must print exactly the right
option. CHECK_PRELUDE is run before each check.
"""

CHECK_PRELUDE = '''
from typing import Annotated
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from fastapi.testclient import TestClient
from pydantic import BaseModel
from sqlalchemy import ForeignKey, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column
from sqlalchemy.pool import StaticPool


class Base(DeclarativeBase):
    pass


class Room(Base):
    __tablename__ = "rooms"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str]


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(unique=True)


def fresh_db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return engine
'''

DUEL = [
    # ---- routes
    dict(id="D01", q='Route /rooms/{room_id} with room_id: int.\nGET /rooms/7 and the route returns room_id + 1. What comes back?',
         options=["8", "71", '"71"', "TypeError", "422"], answer=0,
         check='''app = FastAPI()
@app.get("/rooms/{room_id}")
def one(room_id: int):
    return room_id + 1
print(TestClient(app).get("/rooms/7").json())'''),
    dict(id="D02", q='Only @app.get("/rooms") exists.\nThe client sends POST /rooms. Status code?',
         options=["200", "201", "404", "405", "422"], answer=3,
         check='''app = FastAPI()
@app.get("/rooms")
def rooms():
    return []
print(TestClient(app).post("/rooms").status_code)'''),
    dict(id="D03", q="Only /rooms exists.\nThe client asks GET /room. Status code?",
         options=["200", "400", "404", "405", "422"], answer=2,
         check='''app = FastAPI()
@app.get("/rooms")
def rooms():
    return []
print(TestClient(app).get("/room").status_code)'''),
    dict(id="D04", q="A GET route has no status_code and returns a dict. Status code?",
         options=["200", "201", "202", "204", "301"], answer=0,
         check='''app = FastAPI()
@app.get("/ping")
def ping():
    return {"ok": True}
print(TestClient(app).get("/ping").status_code)'''),
    dict(id="D05", q='The route does raise HTTPException(404, "Room not found").\nWhat body does the client get?',
         options=['{"detail":"Room not found"}', '{"error":"Room not found"}', '"Room not found"',
                  '{"message":"Room not found"}', '{"404":"Room not found"}'], answer=0,
         check='''app = FastAPI()
@app.get("/rooms/{room_id}")
def one(room_id: int):
    raise HTTPException(404, "Room not found")
print(TestClient(app).get("/rooms/1").text)'''),
    # ---- 404 and 422
    dict(id="D06", q='class RoomIn(BaseModel):\n    title: str\n\nPOST /rooms (status_code=201) with {"title": 5}. Status code?',
         options=["200", "201", "400", "422", "500"], answer=3,
         check='''class RoomIn(BaseModel):
    title: str
app = FastAPI()
@app.post("/rooms", status_code=201)
def add(body: RoomIn):
    return body
print(TestClient(app).post("/rooms", json={"title": 5}).status_code)'''),
    dict(id="D07", q="RoomIn has title: str.\nPOST /rooms with the body {}. Status code?",
         options=["200", "201", "404", "422", "500"], answer=3,
         check='''class RoomIn(BaseModel):
    title: str
app = FastAPI()
@app.post("/rooms", status_code=201)
def add(body: RoomIn):
    return body
print(TestClient(app).post("/rooms", json={}).status_code)'''),
    dict(id="D08", q="Which key of a 422 answer holds the list of problems?",
         options=["detail", "errors", "message", "problems", "error"], answer=0,
         check='''class RoomIn(BaseModel):
    title: str
app = FastAPI()
@app.post("/rooms")
def add(body: RoomIn):
    return body
print(next(iter(TestClient(app).post("/rooms", json={}).json())))'''),
    dict(id="D09", q="Route /rooms/{room_id} with room_id: int.\nGET /rooms/1.5. Status code?",
         options=["200", "400", "404", "422", "500"], answer=3,
         check='''app = FastAPI()
@app.get("/rooms/{room_id}")
def one(room_id: int):
    return room_id
print(TestClient(app).get("/rooms/1.5").status_code)'''),
    # ---- PATCH
    dict(id="D10", q="class MessagePatch(BaseModel):\n    text: str | None = None\n    pinned: bool | None = None\n\n"
                     "MessagePatch(pinned=True).model_dump(exclude_unset=True) is:",
         options=["{'pinned': True}", "{'text': None, 'pinned': True}", "{}", "None", "{'text': '', 'pinned': True}"],
         answer=0,
         check='''class MessagePatch(BaseModel):
    text: str | None = None
    pinned: bool | None = None
print(MessagePatch(pinned=True).model_dump(exclude_unset=True))'''),
    dict(id="D11", q='A message has text="hi", pinned=False.\nPATCH sends {"pinned": true}; the route does setattr for each item of '
                     "model_dump(exclude_unset=True). What is text now?",
         options=["'hi'", "None", "''", "True", "KeyError"], answer=0,
         check='''class MessagePatch(BaseModel):
    text: str | None = None
    pinned: bool | None = None
class Msg:
    text = "hi"
    pinned = False
m = Msg()
for k, v in MessagePatch.model_validate({"pinned": True}).model_dump(exclude_unset=True).items():
    setattr(m, k, v)
print(repr(m.text))'''),
    dict(id="D12", q="A PATCH body model where every field has the default None.\nThe client sends {}. Status code?",
         options=["200", "204", "400", "404", "422"], answer=0,
         check='''class MessagePatch(BaseModel):
    text: str | None = None
    pinned: bool | None = None
app = FastAPI()
@app.patch("/messages/{message_id}")
def edit(message_id: int, body: MessagePatch):
    return body.model_dump(exclude_unset=True)
print(TestClient(app).patch("/messages/1", json={}).status_code)'''),
    # ---- query params
    dict(id="D13", q="def list_rooms(q: str | None = None)\nGET /rooms with no ?q. What is q?",
         options=["None", "''", "'q'", "422", "'None'"], answer=0,
         check='''app = FastAPI()
@app.get("/rooms")
def list_rooms(q: str | None = None):
    return {"q": q}
print(TestClient(app).get("/rooms").json()["q"])'''),
    dict(id="D14", q="def items(page: int = 1)\nGET /items?page=3 and the route returns page + 1. What comes back?",
         options=["4", "31", '"31"', "2", "422"], answer=0,
         check='''app = FastAPI()
@app.get("/items")
def items(page: int = 1):
    return page + 1
print(TestClient(app).get("/items?page=3").json())'''),
    dict(id="D15", q="limit: Annotated[int, Query(le=20)] = 5\nGET /rooms?limit=50. Status code?",
         options=["200", "400", "404", "422", "500"], answer=3,
         check='''app = FastAPI()
@app.get("/rooms")
def rooms(limit: Annotated[int, Query(le=20)] = 5):
    return []
print(TestClient(app).get("/rooms?limit=50").status_code)'''),
    dict(id="D16", q="def search(q: str)\nGET /search with no ?q. Status code?",
         options=["200", "400", "404", "422", "500"], answer=3,
         check='''app = FastAPI()
@app.get("/search")
def search(q: str):
    return []
print(TestClient(app).get("/search").status_code)'''),
    dict(id="D17", q="Route /messages with the query parameter room: int.\nWhich URL works?",
         options=["/messages/3", "/messages?room=3", "/messages/room=3", "/messages#room=3", "/messages&room=3"],
         answer=1,
         check='''app = FastAPI()
@app.get("/messages")
def messages(room: int):
    return room
c = TestClient(app)
for url in ["/messages/3", "/messages?room=3", "/messages/room=3", "/messages#room=3", "/messages&room=3"]:
    if c.get(url).status_code == 200:
        print(url)'''),
    dict(id="D18", q="The table has 10 rooms. GET /rooms?limit=3 and the route returns rooms[:limit].\nHow many rooms come back?",
         options=["3", "10", "0", "7", "13"], answer=0,
         check='''ROOMS = [{"id": i} for i in range(1, 11)]
app = FastAPI()
@app.get("/rooms")
def rooms(limit: int = 5):
    return ROOMS[:limit]
print(len(TestClient(app).get("/rooms?limit=3").json()))'''),
    # ---- database
    dict(id="D19", q="Empty rooms table.\nsession.add(room); session.commit()\nWhat is room.id now?",
         options=["1", "0", "None", "-1", "'1'"], answer=0,
         check='''engine = fresh_db()
with Session(engine) as s:
    room = Room(title="Go")
    s.add(room)
    s.commit()
    print(room.id)'''),
    dict(id="D20", q='session.scalars(select(Room).where(Room.title == "zzz")).first()\nNo room has that title. Result?',
         options=["None", "[]", "0", "404", "IndexError"], answer=0,
         check='''engine = fresh_db()
with Session(engine) as s:
    s.add(Room(title="Go"))
    s.commit()
    print(s.scalars(select(Room).where(Room.title == "zzz")).first())'''),
    dict(id="D21", q="session.add(room) but no session.commit().\nThe session closes. Another session looks for the room. Found?",
         options=["No", "Yes", "Only its id", "Only its title", "It raises 500"], answer=0,
         check='''engine = fresh_db()
with Session(engine) as s:
    s.add(Room(title="Go"))
with Session(engine) as s2:
    print("Yes" if s2.scalars(select(Room)).first() else "No")'''),
    dict(id="D22", q='User.name has unique=True.\nTwo users named "aida" are added and committed. What does the commit raise?',
         options=["IntegrityError", "KeyError", "ValueError", "HTTPException", "nothing"], answer=0,
         check='''engine = fresh_db()
try:
    with Session(engine) as s:
        s.add_all([User(name="aida"), User(name="aida")])
        s.commit()
    print("nothing")
except Exception as e:
    print(type(e).__name__)'''),
    dict(id="D23", q="The rooms table has 3 rows.\nlen(session.scalars(select(Room)).all()) is:",
         options=["3", "1", "0", "4", "None"], answer=0,
         check='''engine = fresh_db()
with Session(engine) as s:
    s.add_all([Room(title="a"), Room(title="b"), Room(title="c")])
    s.commit()
    print(len(s.scalars(select(Room)).all()))'''),
    dict(id="D24", q="Which call returns the room with id 5, or None?",
         options=["session.get(Room, 5)", "select(Room, 5)", "Room.get(5)", "session.find(Room, 5)", "session.query(5)"],
         answer=0,
         check='''engine = fresh_db()
with Session(engine) as s:
    s.add_all([Room(title=str(i)) for i in range(1, 6)])
    s.commit()
    ok = s.get(Room, 5).title == "5" and s.get(Room, 6) is None
    ok = ok and not hasattr(Room, "get") and not hasattr(s, "find")
    print("session.get(Room, 5)" if ok else "?")'''),
    # ---- register and login
    dict(id="D25", q='verify_password("abc", hash_password("abc")) is:',
         options=["True", "False", "'abc'", "None", "ValueError"], answer=0,
         check='''from pwdlib import PasswordHash
ph = PasswordHash.recommended()
print(ph.verify("abc", ph.hash("abc")))'''),
    dict(id="D26", q='hash_password("abc") == hash_password("abc") is:',
         options=["False", "True", "None", "'abc'", "TypeError"], answer=0,
         check='''from pwdlib import PasswordHash
ph = PasswordHash.recommended()
print(ph.hash("abc") == ph.hash("abc"))'''),
    dict(id="D27", q="Login with OAuth2PasswordRequestForm.\nWhich two form fields must the client send?",
         options=["username and password", "name and password", "login and pass", "email and password", "user and token"],
         answer=0,
         check='''app = FastAPI()
@app.post("/auth/token")
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()]):
    return {"access_token": form.username, "token_type": "bearer"}
c = TestClient(app)
a = c.post("/auth/token", data={"username": "aida", "password": "12345678"}).status_code
b = c.post("/auth/token", data={"name": "aida", "password": "12345678"}).status_code
print("username and password" if (a, b) == (200, 422) else (a, b))'''),
    dict(id="D28", q="Our login answers with a Token. Which keys does it have?",
         options=["access_token and token_type", "token and user", "jwt and exp", "access_token only", "name and password"],
         answer=0,
         check='''class Token(BaseModel):
    access_token: str
    token_type: str
print(" and ".join(Token.model_fields))'''),
    # ---- 401 and 403
    dict(id="D29", q="A protected route uses OAuth2PasswordBearer.\nThe client sends no Authorization header. Status code?",
         options=["200", "401", "403", "404", "422"], answer=1,
         check='''oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/token")
app = FastAPI()
@app.get("/users/me")
def me(token: Annotated[str, Depends(oauth2_scheme)]):
    return token
print(TestClient(app).get("/users/me").status_code)'''),
    dict(id="D30", q="Same route, no Authorization header again.\nWhat is the detail in the answer?",
         options=["Not authenticated", "Invalid token", "Forbidden", "Unauthorized", "Missing token"], answer=0,
         check='''oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/token")
app = FastAPI()
@app.get("/users/me")
def me(token: Annotated[str, Depends(oauth2_scheme)]):
    return token
print(TestClient(app).get("/users/me").json()["detail"])'''),
]

DUEL_BY_ID = {q["id"]: q for q in DUEL}
