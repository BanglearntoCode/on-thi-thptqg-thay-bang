/** Link thách đấu. Năm hàm đầu khách gọi được; đáp án và điểm người thách chỉ có sau khi nộp. */
import { rpc } from './supabase-client.js';

export const viewChallenge = (code) => rpc('challenge_view', { p_code: code });
export const startChallenge = (code) => rpc('challenge_start', { p_code: code });
export const submitChallenge = (code, ticket, answers) => rpc('challenge_submit', { p_code: code, p_ticket: ticket, p_answers: answers });
export const nameChallenge = (code, ticket, nickname) => rpc('challenge_name', { p_code: code, p_ticket: ticket, p_nickname: nickname });
export const reportChallenge = (code) => rpc('challenge_report', { p_code: code });

export const getChallengeHome = () => rpc('challenge_home');
export const createChallenge = (subject, topic, nickname) => rpc('challenge_create', { p_subject: subject, p_topic: topic, p_nickname: nickname });
export const getChallengeTable = (code) => rpc('challenge_table', { p_code: code });
/** Không có result thì xóa cả link. */
export const removeChallenge = (code, result = null) => rpc('challenge_remove', { p_code: code, p_result: result });
