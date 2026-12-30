const OPERATION_NAMES = Object.freeze(['connection', 'auth', 'sync']);

const createOperationState = () => ({
	phase: 'idle',
	generation: 0,
	pending: false,
	startedAt: 0,
	lastReason: ''
});

const assertOperation = operation => {
	if (!OPERATION_NAMES.includes(operation)) {
		throw new Error(`unsupported runtime operation: ${operation}`);
	}
};

export const createMessageRuntimeCoordinator = ({ now = () => Date.now() } = {}) => {
	let active = true;
	let sessionGeneration = 1;
	const operations = Object.fromEntries(OPERATION_NAMES.map(name => [name, createOperationState()]));

	const snapshot = () => ({
		active,
		sessionGeneration,
		operations: Object.fromEntries(OPERATION_NAMES.map(name => [name, { ...operations[name] }]))
	});

	const start = (operation, { blocked = false, reason = '' } = {}) => {
		assertOperation(operation);
		const state = operations[operation];
		if (!active) {
			return { started: false, reason: 'session-stopped', generation: state.generation };
		}
		if (blocked) {
			state.pending = true;
			state.lastReason = String(reason || 'blocked');
			return { started: false, reason: 'blocked', generation: state.generation };
		}
		if (state.phase === 'running') {
			state.pending = true;
			state.lastReason = String(reason || 'already-running');
			return { started: false, reason: 'already-running', generation: state.generation };
		}
		state.phase = 'running';
		state.pending = false;
		state.generation += 1;
		state.startedAt = Number(now()) || 0;
		state.lastReason = String(reason || 'started');
		return {
			started: true,
			reason: 'started',
			generation: state.generation,
			sessionGeneration
		};
	};

	const request = (operation, reason = 'requested') => {
		assertOperation(operation);
		const state = operations[operation];
		state.pending = true;
		state.lastReason = String(reason || 'requested');
		return { generation: state.generation, running: state.phase === 'running' };
	};

	const complete = (operation, generation, reason = 'completed') => {
		assertOperation(operation);
		const state = operations[operation];
		if (state.phase !== 'running' || Number(generation) !== state.generation) {
			return { accepted: false, pending: state.pending, generation: state.generation };
		}
		const pending = state.pending;
		state.phase = 'idle';
		state.pending = false;
		state.startedAt = 0;
		state.lastReason = String(reason || 'completed');
		return { accepted: true, pending, generation: state.generation };
	};

	const invalidate = (operation, reason = 'invalidated') => {
		assertOperation(operation);
		const state = operations[operation];
		state.generation += 1;
		state.phase = 'idle';
		state.pending = false;
		state.startedAt = 0;
		state.lastReason = String(reason || 'invalidated');
		return state.generation;
	};

	const stopSession = (reason = 'session-stopped') => {
		active = false;
		sessionGeneration += 1;
		OPERATION_NAMES.forEach(name => invalidate(name, reason));
		return snapshot();
	};

	const startSession = (reason = 'session-started') => {
		active = true;
		sessionGeneration += 1;
		OPERATION_NAMES.forEach(name => invalidate(name, reason));
		return snapshot();
	};

	const isCurrent = (operation, generation) => {
		assertOperation(operation);
		return active && operations[operation].phase === 'running' &&
			operations[operation].generation === Number(generation);
	};

	return { complete, invalidate, isCurrent, request, snapshot, start, startSession, stopSession };
};
