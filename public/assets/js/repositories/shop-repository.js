/** Mua khóa: giá, đơn của mình, link gửi bố mẹ và phần quản trị. Mỗi hàm là một lệnh gọi máy chủ. */
import { rpc } from './supabase-client.js';

/** Khách gọi được. { is_on: false } khi chức năng mua đang tắt. isPreview: quản trị xem trước. */
export const getCatalog = (isPreview = false) => rpc('shop_catalog', { p_preview: isPreview });
export const getShopInfo = () => rpc('shop_info');
/** lines: [{ item, term, picks }]. Trả về mã đơn. */
export const createOrder = (lines, isTest = false) => rpc('order_create', { p_items: lines, p_test: isTest });
export const getOrder = (code) => rpc('order_get', { p_code: code });
export const listOrders = () => rpc('order_list');
export const cancelOrder = (code) => rpc('order_cancel', { p_code: code });
export const getSharedOrder = (token) => rpc('order_share', { p_token: token });

// Quản trị
export const getShop = () => rpc('admin_shop');
export const saveItem = (code, change) => rpc('admin_save_item', { p_code: code, p_change: change });
export const saveReceiver = ({ bin, bank, account, name }) => rpc('admin_save_receiver', { p_bin: bin, p_bank: bank, p_account: account, p_name: name });
export const saveShopInfo = (info, isBusiness, isPrivacy) => rpc('admin_save_shop_info', { p_info: info, p_business: isBusiness, p_privacy: isPrivacy });
export const setShop = (isOn) => rpc('admin_set_shop', { p_on: isOn });
export const listShopOrders = ({ view, search, offset }) => rpc('admin_orders', { p_view: view, p_search: search, p_offset: offset });
export const attachPayment = (payment, order, reason) => rpc('admin_attach_payment', { p_mode: payment.mode, p_payment: payment.id, p_order: order, p_reason: reason });
export const closePayment = (payment, reason) => rpc('admin_close_payment', { p_mode: payment.mode, p_payment: payment.id, p_reason: reason });
export const openOrder = (order, received, reason) => rpc('admin_open_order', { p_order: order, p_received: received, p_reason: reason });
export const refundOrder = (order, isRevoked, reason) => rpc('admin_refund_order', { p_order: order, p_revoke: isRevoked, p_reason: reason });
export const contactedOrder = (order, reason) => rpc('admin_contacted_order', { p_order: order, p_reason: reason });
export const getRevenue = () => rpc('admin_revenue');
export const getShopAttention = () => rpc('admin_shop_attention');
