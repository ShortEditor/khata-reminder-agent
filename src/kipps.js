import { config } from './config.js';

/**
 * Thin client for the Kipps.AI public API (backend.kipps.ai/api/docs/).
 * Auth: `Authorization: Api-Key <key>`.
 */
async function call(method, endpoint, body) {
  if (!config.apiKey) throw new Error('KIPPS_API_KEY is not set');
  const res = await fetch(config.base + endpoint, {
    method,
    headers: {
      Authorization: `Api-Key ${config.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, data };
}

export const kipps = {
  // ---- CMS: contacts -----------------------------------------------------
  listContacts(search = '', pageSize = 100) {
    const q = new URLSearchParams({ page_size: String(pageSize) });
    if (search) q.set('search', search);
    return call('GET', `/api/v1/contacts/contacts/?${q}`);
  },
  createContact(contact) {
    return call('POST', '/api/v1/contacts/contacts/', contact);
  },
  updateContact(id, patch) {
    return call('PATCH', `/api/v1/contacts/contacts/${id}/`, patch);
  },
  viewByPhone(phone) {
    return call('GET', `/api/v1/contacts/view-details/${encodeURIComponent(phone)}/`);
  },

  // ---- CMS: custom fields and tags --------------------------------------
  listCustomFields() {
    return call('GET', '/api/v1/contacts/custom-fields/');
  },
  createCustomField(name, type = 'text') {
    return call('POST', '/api/v1/contacts/custom-fields/', { name, type });
  },
  listTags() {
    return call('GET', '/api/v1/contacts/tags/');
  },
  createTag(name) {
    return call('POST', '/api/v1/contacts/tags/', { name });
  },

  // ---- WhatsApp agent ---------------------------------------------------
  listWhatsAppAgents() {
    return call('GET', '/integrations/external/whatsapp/agents/');
  },
  listWhatsAppNumbers() {
    return call('GET', '/integrations/whatsapp-user/');
  },
  listTemplates() {
    return call('GET', '/integrations/get-whatsapp-templates/');
  },
  sendTemplate({ to, templateName, parameters, whatsappNumber, agentUuid }) {
    return call('POST', '/integrations/whatsapp-agent/send-template/', {
      to,
      template_name: templateName,
      parameters: parameters || {},
      whatsapp_number: whatsappNumber || config.whatsappNumber || undefined,
      agent_uuid: agentUuid || config.whatsappAgentUuid || undefined,
    });
  },
  conversations({ search = '', pageSize = 20 } = {}) {
    const q = new URLSearchParams({ agent: 'all', campaign: 'all', page_size: String(pageSize) });
    if (search) q.set('search', search);
    return call('GET', `/integrations/whatsapp-conversation-by-number/?${q}`);
  },
};
