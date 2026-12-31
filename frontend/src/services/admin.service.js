import api from './api';

export const adminService = {
  getOverview: async () => {
    const res = await api.get('/admin/overview');
    return res.data;
  },
  getUsers: async ({ search = '', plan = 'all' } = {}) => {
    const params = {};
    if (search.trim()) params.search = search.trim();
    if (plan && plan !== 'all') params.plan = plan;
    const res = await api.get('/admin/users', { params });
    return res.data;
  },
  getBillings: async ({ search = '', status = 'ALL' } = {}) => {
    const params = {};
    if (search.trim()) params.search = search.trim();
    if (status && status !== 'ALL') params.status = status;
    const res = await api.get('/admin/billings', { params });
    return res.data;
  },
  getTickets: async () => {
    const res = await api.get('/admin/tickets');
    return res.data;
  },
  updateTicketStatus: async (ticketId, status) => {
    const res = await api.patch(`/admin/tickets/${ticketId}`, { status });
    return res.data;
  },
};
