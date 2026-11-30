// Thin client for the Apps Script API. POST with text/plain avoids the CORS preflight.
const Api = {
  token: null,

  async call(fn, args) {
    let res;
    try {
      res = await fetch(CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ fn: fn, token: Api.token, args: args || {} }),
        redirect: 'follow'
      });
    } catch (e) {
      return { success: false, status: 'NETWORK', message: 'Network error. Check the internet connection and retry.', data: { retry: true } };
    }
    try {
      return await res.json();
    } catch (e) {
      return { success: false, status: 'BAD_RESPONSE', message: 'Unexpected response from server. Check the Web App URL in js/config.js.', data: {} };
    }
  }
};
