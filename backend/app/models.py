"""Модель данных. Время визитов хранится как местное время салона без часового пояса."""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import JSON, BigInteger, Boolean, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base
from .timeutil import now


class Category(Base):
    __tablename__ = "categories"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    icon: Mapped[str] = mapped_column(String(40), default="sparkles")
    sort: Mapped[int] = mapped_column(Integer, default=0)
    services: Mapped[list[Service]] = relationship(back_populates="category", order_by="Service.sort")


class Service(Base):
    __tablename__ = "services"
    id: Mapped[int] = mapped_column(primary_key=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    duration: Mapped[int] = mapped_column(Integer, default=60)       # минуты
    price: Mapped[int] = mapped_column(Integer, default=0)           # рубли
    price_from: Mapped[bool] = mapped_column(Boolean, default=False) # «от 2 500 ₽»
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort: Mapped[int] = mapped_column(Integer, default=0)
    category: Mapped[Category] = relationship(back_populates="services")


class Master(Base):
    __tablename__ = "masters"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    title: Mapped[str] = mapped_column(String(120), default="")      # «Мастер маникюра»
    bio: Mapped[str] = mapped_column(Text, default="")
    photo: Mapped[str] = mapped_column(String(200), default="")      # /media/... или пусто
    color: Mapped[str] = mapped_column(String(9), default="#7c6cf2")
    experience: Mapped[int] = mapped_column(Integer, default=1)      # лет
    tg_chat_id: Mapped[str] = mapped_column(String(40), default="")  # уведомления мастеру
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    sort: Mapped[int] = mapped_column(Integer, default=0)
    links: Mapped[list[MasterService]] = relationship(back_populates="master", cascade="all, delete-orphan")
    rules: Mapped[list[WorkRule]] = relationship(back_populates="master", cascade="all, delete-orphan",
                                                  order_by="WorkRule.weekday")


class MasterService(Base):
    """Кто какую услугу делает. Цена и длительность могут отличаться у топ-мастера."""
    __tablename__ = "master_services"
    __table_args__ = (UniqueConstraint("master_id", "service_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    master_id: Mapped[int] = mapped_column(ForeignKey("masters.id", ondelete="CASCADE"))
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id", ondelete="CASCADE"))
    price: Mapped[int | None] = mapped_column(Integer, nullable=True)
    duration: Mapped[int | None] = mapped_column(Integer, nullable=True)
    master: Mapped[Master] = relationship(back_populates="links")
    service: Mapped[Service] = relationship()


class WorkRule(Base):
    """Недельный график: в какие дни и часы мастер работает (weekday 0 = понедельник)."""
    __tablename__ = "work_rules"
    __table_args__ = (UniqueConstraint("master_id", "weekday"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    master_id: Mapped[int] = mapped_column(ForeignKey("masters.id", ondelete="CASCADE"))
    weekday: Mapped[int] = mapped_column(Integer)
    start: Mapped[str] = mapped_column(String(5), default="10:00")
    end: Mapped[str] = mapped_column(String(5), default="20:00")
    break_start: Mapped[str] = mapped_column(String(5), default="")
    break_end: Mapped[str] = mapped_column(String(5), default="")
    master: Mapped[Master] = relationship(back_populates="rules")


class DayOverride(Base):
    """Исключение из графика на дату: выходной, отпуск, больничный или другие часы."""
    __tablename__ = "day_overrides"
    __table_args__ = (UniqueConstraint("master_id", "day"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    master_id: Mapped[int] = mapped_column(ForeignKey("masters.id", ondelete="CASCADE"))
    day: Mapped[date] = mapped_column(Date)
    off: Mapped[bool] = mapped_column(Boolean, default=True)
    start: Mapped[str] = mapped_column(String(5), default="")
    end: Mapped[str] = mapped_column(String(5), default="")
    note: Mapped[str] = mapped_column(String(120), default="")


class Client(Base):
    __tablename__ = "clients"
    id: Mapped[int] = mapped_column(primary_key=True)
    tg_id: Mapped[int | None] = mapped_column(BigInteger, unique=True, nullable=True)   # id Telegram больше 2^31
    first_name: Mapped[str] = mapped_column(String(80), default="")
    last_name: Mapped[str] = mapped_column(String(80), default="")
    username: Mapped[str] = mapped_column(String(80), default="")
    phone: Mapped[str] = mapped_column(String(32), default="")
    note: Mapped[str] = mapped_column(Text, default="")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)    # тестовый клиент из браузера
    bot_started: Mapped[bool] = mapped_column(Boolean, default=False) # можно писать в личку
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    @property
    def name(self) -> str:
        return (f"{self.first_name} {self.last_name}".strip() or self.username or "Клиент")


class Booking(Base):
    __tablename__ = "bookings"
    id: Mapped[int] = mapped_column(primary_key=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id", ondelete="CASCADE"))
    master_id: Mapped[int] = mapped_column(ForeignKey("masters.id", ondelete="CASCADE"))
    service_id: Mapped[int] = mapped_column(ForeignKey("services.id", ondelete="CASCADE"))
    start: Mapped[datetime] = mapped_column(DateTime, index=True)
    end: Mapped[datetime] = mapped_column(DateTime)
    price: Mapped[int] = mapped_column(Integer, default=0)
    # pending - ждёт подтверждения салона, confirmed, done, no_show, cancelled
    status: Mapped[str] = mapped_column(String(16), default="confirmed", index=True)
    comment: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(16), default="miniapp")  # miniapp | admin
    client_confirmed: Mapped[bool] = mapped_column(Boolean, default=False)  # «Приду» из напоминания
    reminded: Mapped[list] = mapped_column(JSON, default=list)        # [24, 2] - отправленные напоминания
    review_asked: Mapped[bool] = mapped_column(Boolean, default=False)
    cancelled_by: Mapped[str] = mapped_column(String(16), default="")  # client | salon
    cancel_reason: Mapped[str] = mapped_column(String(200), default="")
    moved_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)

    client: Mapped[Client] = relationship(lazy="selectin")
    master: Mapped[Master] = relationship(lazy="selectin")
    service: Mapped[Service] = relationship(lazy="selectin")
    review: Mapped[Review | None] = relationship(back_populates="booking", lazy="selectin", uselist=False)


class Review(Base):
    __tablename__ = "reviews"
    id: Mapped[int] = mapped_column(primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id", ondelete="CASCADE"), unique=True)
    rating: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    booking: Mapped[Booking] = relationship(back_populates="review")


class BotMessage(Base):
    """Каждое сообщение бота и каждое действие пользователя в чате.

    Отсюда берёт ленту эмулятор Telegram, а админка показывает журнал."""
    __tablename__ = "bot_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    chat: Mapped[str] = mapped_column(String(64), index=True)   # demo:<tg_id>, demo:admin, tg:<chat_id>
    direction: Mapped[str] = mapped_column(String(4), default="out")  # out - бот, in - пользователь
    text: Mapped[str] = mapped_column(Text, default="")
    buttons: Mapped[list] = mapped_column(JSON, default=list)
    booking_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    kind: Mapped[str] = mapped_column(String(24), default="")    # created, reminder24, review ...
    tg_message_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    delivered: Mapped[bool] = mapped_column(Boolean, default=True)
    error: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[object] = mapped_column(JSON)
