const DEGREE_NOISE_SCALE = 0.00008;

const sampleLaplace = (scale: number): number => {
  const u = Math.random() - 0.5;
  const sign = u < 0 ? -1 : 1;
  return -scale * sign * Math.log(1 - 2 * Math.abs(u));
};

export const addLaplaceNoise = (
  value: number,
  epsilon: number,
  sensitivity: number = 1.0
): number => {
  const safeEpsilon = Math.max(epsilon, 0.0001);
  const scale = sensitivity / safeEpsilon;
  const noise = sampleLaplace(scale);
  return value + noise * DEGREE_NOISE_SCALE;
};

export const applyLaplaceNoiseToLocation = (
  latitude: number,
  longitude: number,
  epsilon: number,
  sensitivity: number = 1.0
) => {
  return {
    latitude: addLaplaceNoise(latitude, epsilon, sensitivity),
    longitude: addLaplaceNoise(longitude, epsilon, sensitivity),
  };
};
