from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from rest_framework.routers import DefaultRouter
from django.urls import path
from .views import (
    FarmViewSet,
    SensorNodeViewSet,
    SensorReadingViewSet,
    TreatmentRecommendationViewSet,
    DiseasePredictionViewSet,
    RiskScoreViewSet,
    PredictView,
    RiskScoreView,
    DiseaseOutbreakView,
    ResidueCalculatorView,
    ResidueCropsView,
    OnlineDiseasePredictionView,
    FarmerGuidanceView,
)

router = DefaultRouter()

router.register("farms", FarmViewSet, basename="farm")
router.register("sensors", SensorNodeViewSet, basename="sensor")
router.register("readings", SensorReadingViewSet, basename="reading")
router.register("treatments", TreatmentRecommendationViewSet, basename="treatment")
router.register("predictions", DiseasePredictionViewSet, basename="prediction")
router.register("risk-scores", RiskScoreViewSet, basename="risk-score")

from .auth_views import RequestOTPView, VerifyOTPView

urlpatterns = router.urls + [
    path("predict/", PredictView.as_view()),
    path("ai/disease-prediction/", OnlineDiseasePredictionView.as_view(), name="ai_disease_prediction"),
    path("ai/farmer-guidance/", FarmerGuidanceView.as_view(), name="ai_farmer_guidance"),
    path("auth/request-otp/", RequestOTPView.as_view(), name="request_otp"),
    path("auth/verify-otp/", VerifyOTPView.as_view(), name="verify_otp"),
    path("outbreaks/", DiseaseOutbreakView.as_view(), name="outbreaks"),
    path("token/", TokenObtainPairView.as_view(), name="token_obtain_pair"),
    path("token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path(
        "risk-score/<int:farm_id>/<str:disease>/",
        RiskScoreView.as_view()
    ),
    path("residue/calculate/", ResidueCalculatorView.as_view(), name="residue_calculate"),
    path("residue/crops/", ResidueCropsView.as_view(), name="residue_crops"),
]