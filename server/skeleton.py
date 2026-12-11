"""The base Team API. Every team starts from this file; task code is added after it.

It is sent as text to the students' browsers (Pyodide) and to the referee. It follows the
names of lab 16: User.name, Room.title, SessionDep, create_access_token.
Schemas, errors with their handlers, helpers and CurrentUser are not here: the teams
write them as foundation tasks (UF, AF, RF, MF in tasks.py).
"""

BASE = '''\
# ===== Team API base (given, read-only) =====
from typing import Annotated
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import APIRouter, Depends, FastAPI, Query, Request
from fastapi.responses import JSONResponse
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pwdlib import PasswordHash
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import ForeignKey, create_engine, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker
from sqlalchemy.pool import StaticPool

# ---------- database ----------
engine = create_engine(
    "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
)
SessionLocal = sessionmaker(engine)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]

    messages: Mapped[list["Message"]] = relationship(back_populates="author")


class Room(Base):
    __tablename__ = "rooms"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str]

    messages: Mapped[list["Message"]] = relationship(
        back_populates="room", cascade="all, delete-orphan"
    )


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[int] = mapped_column(primary_key=True)
    room_id: Mapped[int] = mapped_column(ForeignKey("rooms.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    text: Mapped[str]
    pinned: Mapped[bool] = mapped_column(default=False)

    room: Mapped["Room"] = relationship(back_populates="messages")
    author: Mapped["User"] = relationship(back_populates="messages")


Base.metadata.create_all(engine)


def get_db():
    with SessionLocal() as session:
        yield session


SessionDep = Annotated[Session, Depends(get_db)]

# ---------- security ----------
password_hash = PasswordHash.recommended()
SECRET_KEY = "api-siege-training-key-0123456789abcdef"
ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    return password_hash.verify(password, hashed)


def create_access_token(sub: str, minutes: int = 30) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=minutes)
    return jwt.encode({"sub": sub, "exp": exp}, SECRET_KEY, algorithm=ALGORITHM)


def read_access_token(token: str) -> dict:
    return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/token")


# ---------- app and routers ----------
app = FastAPI(title="Team API")
users_router = APIRouter(prefix="/users", tags=["users"])
auth_router = APIRouter(prefix="/auth", tags=["auth"])
rooms_router = APIRouter(prefix="/rooms", tags=["rooms"])
messages_router = APIRouter(prefix="/rooms/{room_id}/messages", tags=["messages"])


# ===== Team tasks (added by players) =====
'''

FOOTER = '''
# ===== end of team tasks =====
app.include_router(users_router)
app.include_router(auth_router)
app.include_router(rooms_router)
app.include_router(messages_router)
'''
