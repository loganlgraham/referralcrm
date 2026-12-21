type ChatOptions = {
  temperature?: number;
  maxCompletionTokens?: number;
};

// Keep the previous output ceiling for requests without a smaller task-specific limit.
export function openAIChatOptions({ temperature = 0, maxCompletionTokens = 16_384 }: ChatOptions = {}) {
  return {
    model: process.env.OPENAI_MODEL?.trim() || 'gpt-6-luna',
    // Preserve custom temperatures and reserve even the shortest budgets for visible output.
    reasoning_effort: 'none' as const,
    temperature,
    max_completion_tokens: maxCompletionTokens,
    store: false,
  };
}
