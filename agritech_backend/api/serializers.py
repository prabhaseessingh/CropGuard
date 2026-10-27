from rest_framework import serializers

from .models import (
    DiseasePrediction,
    Farm,
    FarmerMemory,
    FarmerProfile,
    RiskScore,
    SensorNode,
    SensorReading,
    TreatmentRecommendation,
)


class FarmSerializer(serializers.ModelSerializer):
    class Meta:
        model = Farm
        fields = "__all__"
        read_only_fields = ("user",)

    def create(self, validated_data):
        if "user" not in validated_data:
            request = self.context.get("request")
            if request and hasattr(request, "user") and request.user.is_authenticated:
                validated_data["user"] = request.user
        return super().create(validated_data)


class SensorNodeSerializer(serializers.ModelSerializer):
    def validate_farm(self, farm):
        request = self.context.get("request")
        if request and hasattr(request, "user") and request.user.is_authenticated and farm.user != request.user:
            raise serializers.ValidationError("You do not own this farm.")
        return farm

    class Meta:
        model = SensorNode
        fields = "__all__"


class SensorReadingSerializer(serializers.ModelSerializer):
    client_uuid = serializers.UUIDField(required=False)

    def validate_sensor_node(self, sensor_node):
        request = self.context.get("request")
        if request and hasattr(request, "user") and request.user.is_authenticated and sensor_node.farm.user != request.user:
            raise serializers.ValidationError("You do not own this sensor node.")
        return sensor_node

    def validate(self, attrs):
        ranges = {
            "temperature": (-40, 70),
            "humidity": (0, 100),
            "soil_moisture": (0, 4095),
            "rainfall_mm": (0, 500),
        }
        for field, (minimum, maximum) in ranges.items():
            value = attrs.get(field)
            if value is not None and not minimum <= value <= maximum:
                raise serializers.ValidationError({field: f"Must be between {minimum} and {maximum}."})
        return attrs

    class Meta:
        model = SensorReading
        fields = "__all__"


class TreatmentRecommendationSerializer(serializers.ModelSerializer):
    class Meta:
        model = TreatmentRecommendation
        fields = "__all__"


class DiseasePredictionSerializer(serializers.ModelSerializer):
    client_uuid = serializers.UUIDField(required=False)

    def validate_farm(self, farm):
        request = self.context.get("request")
        if request and hasattr(request, "user") and request.user.is_authenticated and farm.user != request.user:
            raise serializers.ValidationError("You do not own this farm.")
        return farm

    class Meta:
        model = DiseasePrediction
        fields = "__all__"


class RiskScoreSerializer(serializers.ModelSerializer):
    class Meta:
        model = RiskScore
        fields = "__all__"


class FarmerProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = FarmerProfile
        fields = "__all__"
        read_only_fields = ("user",)


class FarmerMemorySerializer(serializers.ModelSerializer):
    class Meta:
        model = FarmerMemory
        fields = "__all__"
        read_only_fields = ("user",)


class PredictSerializer(serializers.Serializer):
    image = serializers.ImageField(required=True, allow_empty_file=False)
    farm_id = serializers.IntegerField(required=False, min_value=1)
    sensor_reading_id = serializers.IntegerField(required=False, min_value=1)
    captured_at = serializers.DateTimeField(required=False)

    def validate_image(self, image):
        if image.size > 8 * 1024 * 1024:
            raise serializers.ValidationError("Image must be 8 MB or smaller.")
        return image


class OnlineDiseasePredictionSerializer(serializers.Serializer):
    language = serializers.ChoiceField(choices=("en", "hi", "pa", "bn", "ta"))
    images = serializers.ListField(
        child=serializers.CharField(max_length=2_000_000),
        min_length=1,
        max_length=3,
    )

    def validate_images(self, images):
        if sum(len(image) for image in images) > 4_000_000:
            raise serializers.ValidationError("Combined image data must be 4 MB or smaller.")
        return images


class FarmReadingSerializer(serializers.Serializer):
    timestamp = serializers.DateTimeField()
    temperature = serializers.FloatField(required=False, allow_null=True, min_value=-40, max_value=70)
    humidity = serializers.FloatField(required=False, allow_null=True, min_value=0, max_value=100)
    soil_moisture = serializers.FloatField(required=False, allow_null=True, min_value=0, max_value=4095)
    rain_raw = serializers.FloatField(required=False, allow_null=True, min_value=0, max_value=4095)
    leaf_wet_raw = serializers.FloatField(required=False, allow_null=True, min_value=0, max_value=4095)
    flow_lpm = serializers.FloatField(required=False, allow_null=True, min_value=0, max_value=1000)


class FarmerGuidanceSerializer(serializers.Serializer):
    language = serializers.ChoiceField(choices=("en", "hi", "pa", "bn", "ta"))
    readings = FarmReadingSerializer(many=True, allow_empty=False, max_length=30)


class PredictionFeedbackSerializer(serializers.Serializer):
    was_correct = serializers.BooleanField(required=True)
