import type { AdapterProvider } from '../provider.ts';
import { MockAdapter } from './adapter.ts';
import {
	MOCK_DEFAULT_PREFIX,
	MOCK_TYPE,
	parseMockConfig,
	type MockConfig
} from './config.ts';

export const mockProvider: AdapterProvider<MockConfig> = {
	type: MOCK_TYPE,
	defaultPrefix: MOCK_DEFAULT_PREFIX,
	isDefault: true,
	matchesAlias: (alias) => {
		const lower = alias.toLowerCase();
		return lower.includes('mock') || lower.includes('demo');
	},
	parseConfig: parseMockConfig,
	async createAdapter(config) {
		const adapter = new MockAdapter(config);
		await adapter.initialize();
		return adapter;
	}
};
