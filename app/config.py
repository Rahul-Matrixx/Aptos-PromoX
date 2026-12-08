import os


DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./p3.db")
SEARCH_NODE_LIMIT = int(os.getenv("SEARCH_NODE_LIMIT", "200000"))
SEARCH_ACTION_LIMIT = int(os.getenv("SEARCH_ACTION_LIMIT", "800"))
RULE_REFRESH_SECONDS = float(os.getenv("RULE_REFRESH_SECONDS", "5"))
