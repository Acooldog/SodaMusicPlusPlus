export function createBridgeClient(request) {
  return {
    restore(input) {
      return request('restore', input);
    },
  };
}

export function createNativeCacheGateway(prepare) {
  return { prepare };
}
