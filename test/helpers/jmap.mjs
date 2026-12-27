export const MAIL = 'urn:ietf:params:jmap:mail';

export const sessionBody = {
  apiUrl: 'https://api.fastmail.com/jmap/api/',
  primaryAccounts: { [MAIL]: 'acc1' },
};

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function emailGetResponse(list, extraResponses = []) {
  return {
    methodResponses: [...extraResponses, ['Email/get', { list }, 'g']],
  };
}

export function jmapEnvelope(entry) {
  return emailGetResponse([entry]);
}
