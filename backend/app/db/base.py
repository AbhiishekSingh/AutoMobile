"""Single place that imports every model so SQLAlchemy's metadata
(and Alembic, later) knows about all tables. Import this before create_all."""
from app.core.database import Base  # noqa: F401

# import all module models to register them on Base.metadata
from app.modules.users import models as user_models   # noqa: F401
from app.modules.leads import models as lead_models    # noqa: F401
from app.modules.quotations import models as quotation_models  # noqa: F401
from app.modules.notifications import models as notification_models  # noqa: F401
from app.modules.audit import models as audit_models  # noqa: F401
from app.modules.documents import models as document_models  # noqa: F401
from app.modules.payments import models as payment_models  # noqa: F401
from app.modules.handoffs import models as handoff_models  # noqa: F401
from app.modules.stock import models as stock_models  # noqa: F401
from app.modules.vstock import models as vstock_models  # noqa: F401
from app.modules.targets import models as target_models  # noqa: F401
from app.modules.whatsapp import models as whatsapp_models  # noqa: F401
from app.modules.pricing import models as pricing_models  # noqa: F401
from app.modules.stock_requests import models as stock_request_models  # noqa: F401
