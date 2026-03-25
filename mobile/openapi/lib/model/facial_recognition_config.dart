//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//
// @dart=2.18

// ignore_for_file: unused_element, unused_import
// ignore_for_file: always_put_required_named_parameters_first
// ignore_for_file: constant_identifier_names
// ignore_for_file: lines_longer_than_80_chars

part of openapi.api;

class FacialRecognitionConfig {
  /// Returns a new [FacialRecognitionConfig] instance.
  FacialRecognitionConfig({
    required this.enabled,
    required this.maxDistance,
    required this.minFaces,
    required this.minScore,
    required this.modelName,
    required this.temporalPenaltyEnabled,
    required this.temporalPenaltyFactor,
  });

  /// Whether the task is enabled
  bool enabled;

  /// Maximum distance threshold for face recognition
  ///
  /// Minimum value: 0.1
  /// Maximum value: 2
  double maxDistance;

  /// Minimum number of faces required for recognition
  ///
  /// Minimum value: 1
  int minFaces;

  /// Minimum confidence score for face detection
  ///
  /// Minimum value: 0.1
  /// Maximum value: 1
  double minScore;

  /// Name of the model to use
  String modelName;

  /// Enable temporal penalty for face recognition
  bool temporalPenaltyEnabled;

  /// Factor for temporal penalty calculation
  ///
  /// Minimum value: 0
  double temporalPenaltyFactor;

  @override
  bool operator ==(Object other) => identical(this, other) || other is FacialRecognitionConfig &&
    other.enabled == enabled &&
    other.maxDistance == maxDistance &&
    other.minFaces == minFaces &&
    other.minScore == minScore &&
    other.modelName == modelName &&
    other.temporalPenaltyEnabled == temporalPenaltyEnabled &&
    other.temporalPenaltyFactor == temporalPenaltyFactor;

  @override
  int get hashCode =>
    // ignore: unnecessary_parenthesis
    (enabled.hashCode) +
    (maxDistance.hashCode) +
    (minFaces.hashCode) +
    (minScore.hashCode) +
    (modelName.hashCode) +
    (temporalPenaltyEnabled.hashCode) +
    (temporalPenaltyFactor.hashCode);

  @override
  String toString() => 'FacialRecognitionConfig[enabled=$enabled, maxDistance=$maxDistance, minFaces=$minFaces, minScore=$minScore, modelName=$modelName, temporalPenaltyEnabled=$temporalPenaltyEnabled, temporalPenaltyFactor=$temporalPenaltyFactor]';

  Map<String, dynamic> toJson() {
    final json = <String, dynamic>{};
      json[r'enabled'] = this.enabled;
      json[r'maxDistance'] = this.maxDistance;
      json[r'minFaces'] = this.minFaces;
      json[r'minScore'] = this.minScore;
      json[r'modelName'] = this.modelName;
      json[r'temporalPenaltyEnabled'] = this.temporalPenaltyEnabled;
      json[r'temporalPenaltyFactor'] = this.temporalPenaltyFactor;
    return json;
  }

  /// Returns a new [FacialRecognitionConfig] instance and imports its values from
  /// [value] if it's a [Map], null otherwise.
  // ignore: prefer_constructors_over_static_methods
  static FacialRecognitionConfig? fromJson(dynamic value) {
    upgradeDto(value, "FacialRecognitionConfig");
    if (value is Map) {
      final json = value.cast<String, dynamic>();

      return FacialRecognitionConfig(
        enabled: mapValueOfType<bool>(json, r'enabled')!,
        maxDistance: (mapValueOfType<num>(json, r'maxDistance')!).toDouble(),
        minFaces: mapValueOfType<int>(json, r'minFaces')!,
        minScore: (mapValueOfType<num>(json, r'minScore')!).toDouble(),
        modelName: mapValueOfType<String>(json, r'modelName')!,
        temporalPenaltyEnabled: mapValueOfType<bool>(json, r'temporalPenaltyEnabled')!,
        temporalPenaltyFactor: (mapValueOfType<num>(json, r'temporalPenaltyFactor')!).toDouble(),
      );
    }
    return null;
  }

  static List<FacialRecognitionConfig> listFromJson(dynamic json, {bool growable = false,}) {
    final result = <FacialRecognitionConfig>[];
    if (json is List && json.isNotEmpty) {
      for (final row in json) {
        final value = FacialRecognitionConfig.fromJson(row);
        if (value != null) {
          result.add(value);
        }
      }
    }
    return result.toList(growable: growable);
  }

  static Map<String, FacialRecognitionConfig> mapFromJson(dynamic json) {
    final map = <String, FacialRecognitionConfig>{};
    if (json is Map && json.isNotEmpty) {
      json = json.cast<String, dynamic>(); // ignore: parameter_assignments
      for (final entry in json.entries) {
        final value = FacialRecognitionConfig.fromJson(entry.value);
        if (value != null) {
          map[entry.key] = value;
        }
      }
    }
    return map;
  }

  // maps a json object with a list of FacialRecognitionConfig-objects as value to a dart map
  static Map<String, List<FacialRecognitionConfig>> mapListFromJson(dynamic json, {bool growable = false,}) {
    final map = <String, List<FacialRecognitionConfig>>{};
    if (json is Map && json.isNotEmpty) {
      // ignore: parameter_assignments
      json = json.cast<String, dynamic>();
      for (final entry in json.entries) {
        map[entry.key] = FacialRecognitionConfig.listFromJson(entry.value, growable: growable,);
      }
    }
    return map;
  }

  /// The list of required keys that must be present in a JSON.
  static const requiredKeys = <String>{
    'enabled',
    'maxDistance',
    'minFaces',
    'minScore',
    'modelName',
    'temporalPenaltyEnabled',
    'temporalPenaltyFactor',
  };
}

