import os


PROMOTION_ADMIN_API_KEY = os.getenv("PROMOTION_ADMIN_API_KEY", "")
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./p3.db")
SEARCH_NODE_LIMIT = int(os.getenv("SEARCH_NODE_LIMIT", "200000"))
SEARCH_ACTION_LIMIT = int(os.getenv("SEARCH_ACTION_LIMIT", "800"))
RULE_REFRESH_SECONDS = float(os.getenv("RULE_REFRESH_SECONDS", "5"))

JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "dev-only-change-me-jwt-secret")
JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "1440"))
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]
