import {
	type Attachment,
	CheckboxBuilder,
	FileUploadBuilder,
	ModalBuilder,
	RadioGroupBuilder,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle,
} from 'discord.js';

interface BaseField<Id extends string> {
	id: Id;
	/** Max 45 characters. */
	label: string;
	/** Defaults to false, unlike discord.js. An optional field reads as `string | null`. */
	required?: boolean;
	/** Max 100 characters, shown under the label. */
	description?: string;
}

export interface TextField<Id extends string = string> extends BaseField<Id> {
	type?: 'text';
	/** Defaults to `short`. */
	style?: 'short' | 'paragraph';
	placeholder?: string;
	/** Prefilled value. */
	value?: string;
	minLength?: number;
	maxLength?: number;
}

export interface FieldChoice {
	/** Max 100 characters. */
	label: string;
	value: string;
	description?: string;
	default?: boolean;
}

/** One of a few choices, as radio buttons. Reads as the chosen `value`. */
export interface RadioField<Id extends string = string> extends BaseField<Id> {
	type: 'radio';
	options: readonly FieldChoice[];
}

/** One of up to 25 choices, as a dropdown. Reads as the chosen `value`. */
export interface SelectField<Id extends string = string> extends BaseField<Id> {
	type: 'select';
	options: readonly FieldChoice[];
	placeholder?: string;
}

/** A tick box. Reads as a boolean. */
export interface CheckboxField<Id extends string = string> extends Omit<BaseField<Id>, 'required'> {
	type: 'checkbox';
	default?: boolean;
}

/** Uploaded files. Reads as an `Attachment[]`, empty when there are none. */
export interface FileField<Id extends string = string> extends BaseField<Id> {
	type: 'file';
	/** Defaults to 1. */
	minValues?: number;
	/** Defaults to 1. */
	maxValues?: number;
}

export type ModalField<Id extends string = string> = TextField<Id> | RadioField<Id> | SelectField<Id> | CheckboxField<Id> | FileField<Id>;

/** What `ctx.fields` holds for these fields. */
export type FieldValues<F extends readonly ModalField[]> = {
	[K in F[number] as K['id']]: K extends { type: 'checkbox' }
		? boolean
		: K extends { type: 'file' }
			? Attachment[]
			: K extends { required: true }
				? string
				: string | null;
};

export type ParamValues<P extends readonly string[]> = {
	[K in P[number]]: string;
};

const STYLES = {
	short: TextInputStyle.Short,
	paragraph: TextInputStyle.Paragraph,
} as const;

/** Discord's cap on a customId, which has to hold the id and every param. */
const MAX_CUSTOM_ID = 100;
const MAX_FIELDS = 5;

/** `report` with `{ messageId: '123' }` is `report:123`. The values travel in the customId, so an open modal survives a restart. */
function encodeCustomId(id: string, params: readonly string[], values: Record<string, string>) {
	const parts = [id, ...params.map((name) => values[name] ?? '')];

	for (const [index, part] of parts.entries()) {
		if (part.includes(':')) {
			const which = index === 0 ? 'modal id' : `param '${params[index - 1]}'`;
			throw new Error(`${which} cannot contain ':' — it separates params`);
		}
	}

	const customId = parts.join(':');

	if (customId.length > MAX_CUSTOM_ID) {
		throw new Error(`customId '${customId}' is ${customId.length} chars, max is ${MAX_CUSTOM_ID}`);
	}

	return customId;
}

export function decodeCustomId(customId: string) {
	const [id = '', ...params] = customId.split(':');
	return { id, params };
}

export interface ModalShape {
	id: string;
	title: string;
	params?: readonly string[];
	fields: readonly ModalField[];
}

/**
 * The Discord modal for a definition. `values` fills its `params`; `prefill` is
 * the text a field starts with, by field id, for an edit form.
 */
export function toModalBuilder(modal: ModalShape, values: Record<string, string> = {}, prefill: Record<string, string | undefined> = {}) {
	if (modal.fields.length > MAX_FIELDS) {
		throw new Error(`Modal '${modal.id}' has ${modal.fields.length} fields, max is ${MAX_FIELDS}`);
	}

	const builder = new ModalBuilder().setCustomId(encodeCustomId(modal.id, modal.params ?? [], values)).setTitle(modal.title.slice(0, 45));

	for (const field of modal.fields) {
		builder.addLabelComponents((label) => {
			label.setLabel(field.label.slice(0, 45));
			if (field.description) label.setDescription(field.description.slice(0, 100));

			switch (field.type) {
				case 'radio':
					return label.setRadioGroupComponent(
						new RadioGroupBuilder()
							.setCustomId(field.id)
							.setRequired(field.required ?? false)
							.setOptions(field.options.map(choice)),
					);
				case 'select': {
					const menu = new StringSelectMenuBuilder()
						.setCustomId(field.id)
						.setRequired(field.required ?? false)
						.setOptions(field.options.map(choice));
					if (field.placeholder) menu.setPlaceholder(field.placeholder);
					return label.setStringSelectMenuComponent(menu);
				}
				case 'checkbox':
					return label.setCheckboxComponent(new CheckboxBuilder().setCustomId(field.id).setDefault(field.default ?? false));
				case 'file': {
					const upload = new FileUploadBuilder().setCustomId(field.id).setRequired(field.required ?? false);
					if (field.minValues !== undefined) upload.setMinValues(field.minValues);
					if (field.maxValues !== undefined) upload.setMaxValues(field.maxValues);
					return label.setFileUploadComponent(upload);
				}
				default: {
					const input = new TextInputBuilder()
						.setCustomId(field.id)
						.setStyle(STYLES[field.style ?? 'short'])
						.setRequired(field.required ?? false);

					if (field.placeholder) input.setPlaceholder(field.placeholder);
					const value = prefill[field.id] || field.value;
					if (value) input.setValue(value);
					if (field.minLength !== undefined) input.setMinLength(field.minLength);
					if (field.maxLength !== undefined) input.setMaxLength(field.maxLength);
					return label.setTextInputComponent(input);
				}
			}
		});
	}

	return builder;
}

function choice(option: FieldChoice) {
	return {
		label: option.label.slice(0, 100),
		value: option.value,
		...(option.description ? { description: option.description.slice(0, 100) } : {}),
		...(option.default ? { default: true } : {}),
	};
}

/** The part of discord.js's `ModalSubmitFields` that's read here. */
export interface FieldSource {
	getTextInputValue(id: string): string;
	getStringSelectValues(id: string): readonly string[];
	getRadioGroup(id: string): string | null;
	getCheckbox(id: string): boolean;
	getUploadedFiles(id: string, required?: boolean): ReadonlyMap<string, Attachment> | null;
}

/**
 * The submitted values. Discord sends `""` for an empty optional field; it
 * becomes `null`, so `?? 'default'` works. A field missing from the submitted
 * form (the modal was open while you changed it) reads as empty too.
 */
export function readFields(fields: readonly ModalField[], source: FieldSource): Record<string, string | boolean | null | Attachment[]> {
	const attempt = <T>(read: () => T | null | undefined, fallback: T): T => {
		try {
			return read() ?? fallback;
		} catch {
			return fallback;
		}
	};

	return Object.fromEntries(
		fields.map((field) => {
			if (field.type === 'checkbox') return [field.id, attempt(() => source.getCheckbox(field.id), false)];
			if (field.type === 'file') {
				const files = attempt(() => source.getUploadedFiles(field.id), null);
				return [field.id, files ? [...files.values()] : []];
			}

			const raw =
				field.type === 'radio'
					? attempt(() => source.getRadioGroup(field.id), '')
					: field.type === 'select'
						? attempt(() => source.getStringSelectValues(field.id)[0], '')
						: attempt(() => source.getTextInputValue(field.id), '');

			return [field.id, field.required ? raw : raw.trim() || null];
		}),
	);
}
