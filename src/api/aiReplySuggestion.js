import http from './httpRequest.js';

export const generateAiReplySuggestions = (peerUserId, idempotencyKey, options = {}) => http({
	url: `/ai/relationships/${peerUserId}/reply-suggestions`,
	method: 'POST',
	data: { idempotencyKey },
	idempotencyKey,
	signal: options.signal,
	timeout: 10000,
	useFailover: false,
	hideErrorMessage: true
});

export const getAiReplySuggestionTask = (peerUserId, requestKey, options = {}) => http({
	url: `/ai/relationships/${peerUserId}/reply-suggestions/requests/${encodeURIComponent(requestKey)}`,
	method: 'GET',
	signal: options.signal,
	timeout: 10000,
	useFailover: false,
	hideErrorMessage: true
});

export const recordAiReplySuggestionOutcome = (
	peerUserId, suggestionId, outcomeType, idempotencyKey, relatedMessageId = null
) => http({
	url: `/ai/relationships/${peerUserId}/reply-suggestions/${suggestionId}/outcomes`,
	method: 'POST',
	data: { outcomeType, idempotencyKey, relatedMessageId },
	hideErrorMessage: true
});
