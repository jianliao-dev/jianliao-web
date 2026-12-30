export const createLatestRequestScope = () => {
	let currentScope = null;
	let nextId = 0;

	const cancel = () => {
		if (currentScope && currentScope.controller && !currentScope.controller.signal.aborted) {
			currentScope.controller.abort();
		}
		currentScope = null;
	};

	return {
		begin() {
			cancel();
			const controller = typeof AbortController === 'function' ? new AbortController() : null;
			currentScope = {
				id: ++nextId,
				controller,
				signal: controller ? controller.signal : undefined
			};
			return currentScope;
		},
		current() {
			return currentScope;
		},
		isCurrent(scope) {
			return Boolean(scope && currentScope === scope && !(scope.signal && scope.signal.aborted));
		},
		cancel
	};
};
