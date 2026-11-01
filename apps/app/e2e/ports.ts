function configuredPort(name: string, fallback: number): number {
  return Number(process.env[name] || fallback);
}

export const localPort = configuredPort('E2E_LOCAL_PORT', 4391);
export const hostedOnPort = configuredPort('E2E_HOSTED_ON_PORT', 4392);
export const hostedOffPort = configuredPort('E2E_HOSTED_OFF_PORT', 4393);
export const mockPort = configuredPort('E2E_MOCK_PORT', 4394);

export const localBaseURL = `http://127.0.0.1:${localPort}`;
export const hostedOnBaseURL = `http://127.0.0.1:${hostedOnPort}`;
export const hostedOffBaseURL = `http://127.0.0.1:${hostedOffPort}`;
export const mockBaseURL = `http://127.0.0.1:${mockPort}`;
