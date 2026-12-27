/** Labels for the recorded runs, used by both diagrams. */
export const questionNames = {
	department: 'Which department?',
	urgency: 'How urgent?',
	churn_risk: 'Will they leave?'
};

export const exampleNames: Record<string, string> = {
	refund: 'Double charge',
	outage: 'Login outage',
	praise: 'Happy user'
};

/** In the order the model sees them, which is alphabetical for named options. */
export const answerNames = {
	department: ['billing', 'other', 'technical'],
	urgency: ['not urgent', 'soon', 'blocking'],
	churn_risk: ['no', 'yes']
};

export type QuestionId = keyof typeof questionNames;

export function softmax(logits: number[], temperature: number): number[] {
	const top = Math.max(...logits);
	const powers = logits.map((value) => Math.exp((value - top) / temperature));
	const sum = powers.reduce((a, b) => a + b, 0);
	return powers.map((value) => value / sum);
}
