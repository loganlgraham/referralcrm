import { MockFubOperationError, type MockFubClient } from '@/lib/fub/mock-fub-orchestrator';
import { KRISTEN_FUB_BROKER_ID, fubAssignmentTags, type MockFubNoteInput } from '@/lib/fub/fub-send-policy';
import { FUB_NEW_LEAD_AUDIT_PLAYBOOK, type FubEnrollment } from '@/lib/fub/automations';
import { isFubContactCustomField, type FubContactCustomFields } from '@/lib/fub/contact-custom-fields';

export type MockFubPersonState = {
  fixtureRunId: string;
  personId: number;
  referralId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  assignedUserId: number | null;
  assignedLenderId?: number | null;
  source?: string;
  tags?: string[];
  fields: Record<string, string>;
  notes: Array<MockFubNoteInput & { createdAt: Date }>;
  automationEnrollments?: FubEnrollment[];
  operationKeys: string[];
};

export type MockFubPersonRepository = {
  findByReferral(
    fixtureRunId: string,
    referralId: string,
  ): Promise<MockFubPersonState | null>;
  findByPersonId(
    fixtureRunId: string,
    personId: number,
  ): Promise<MockFubPersonState | null>;
  nextPersonId(fixtureRunId: string): Promise<number>;
  create(person: MockFubPersonState): Promise<MockFubPersonState>;
  save(person: MockFubPersonState, customFields?: FubContactCustomFields): Promise<MockFubPersonState>;
};

export type MockFubOperationName =
  | 'update_contact'
  | 'resolve_customer'
  | 'assign_agent'
  | 'populate_fields'
  | 'add_note'
  | 'start_automation';

export type MockFubBehavior = (event: {
  operation: MockFubOperationName;
  phase: 'before' | 'after';
  operationKey: string;
}) => Promise<void> | void;

function hasOperation(person: MockFubPersonState, operationKey: string): boolean {
  return person.operationKeys.includes(operationKey);
}

async function requiredPerson(
  repository: MockFubPersonRepository,
  fixtureRunId: string,
  personId: number,
): Promise<MockFubPersonState> {
  const person = await repository.findByPersonId(fixtureRunId, personId);
  if (!person) throw new Error(`Mock FUB person ${personId} was not found.`);
  return person;
}

async function notify(
  behavior: MockFubBehavior | undefined,
  operation: MockFubOperationName,
  phase: 'before' | 'after',
  operationKey: string,
): Promise<void> {
  await behavior?.({ operation, phase, operationKey });
}

export function createMockFubClient(input: {
  fixtureRunId: string;
  repository: MockFubPersonRepository;
  behavior?: MockFubBehavior;
  now?: () => Date;
}): MockFubClient {
  const now = input.now ?? (() => new Date());

  return {
    async updateContact(operation) {
      const person = await requiredPerson(input.repository, input.fixtureRunId, operation.personId);
      if (hasOperation(person, operation.operationKey)) return;
      if ((operation.intakeRoute && (operation.route === 'AHA' || operation.expectedOwnerId !== KRISTEN_FUB_BROKER_ID || operation.transferToUserId)) ||
          person.assignedUserId !== operation.expectedOwnerId ||
          Object.entries({ ...operation.confirmedFields, ...operation.customFields }).some(([key, value]) => person.fields[key]?.trim() && person.fields[key] !== value)) {
        throw new MockFubOperationError('definitive', 'conflict', 'Check the existing contact details and owner in FUB before continuing.', 409);
      }
      await notify(input.behavior, 'update_contact', 'before', operation.operationKey);
      if (operation.transferToUserId) person.assignedUserId = operation.transferToUserId;
      const tags = operation.intakeRoute
        ? [...fubAssignmentTags(operation.route), ...(operation.mcTag ? [operation.mcTag] : [])]
        : operation.route === 'AGIT' ? ['AGIT'] : [];
      if (tags.length) person.tags = Array.from(new Set([...(person.tags ?? []), ...tags]));
      Object.assign(person.fields, operation.customFields);
      person.operationKeys.push(operation.operationKey);
      await input.repository.save(person, operation.customFields);
      await notify(input.behavior, 'update_contact', 'after', operation.operationKey);
    },

    async resolveCustomer(operation) {
      const existing = await input.repository.findByReferral(
        input.fixtureRunId,
        operation.referralId,
      );
      if (existing) {
        return { personId: existing.personId, created: false, source: existing.source };
      }

      await notify(
        input.behavior,
        'resolve_customer',
        'before',
        operation.operationKey,
      );
      const personId = await input.repository.nextPersonId(input.fixtureRunId);
      const created = await input.repository.create({
        fixtureRunId: input.fixtureRunId,
        personId,
        referralId: operation.referralId,
        firstName: operation.customer.firstName,
        lastName: operation.customer.lastName,
        email: operation.customer.email,
        phone: operation.customer.phone,
        assignedUserId: null,
        source: operation.leadSource ?? 'Referrio',
        fields: {},
        notes: [],
        automationEnrollments: [],
        operationKeys: [operation.operationKey],
      });
      await notify(
        input.behavior,
        'resolve_customer',
        'after',
        operation.operationKey,
      );
      return {
        personId: created.personId,
        source: created.source,
        created: created.personId === personId,
      };
    },

    async assignAgent(operation) {
      const person = await requiredPerson(
        input.repository,
        input.fixtureRunId,
        operation.personId,
      );
      if (operation.preserveExistingAssignment && person.assignedUserId && person.assignedUserId > 0) {
        return { previousUserId: person.assignedUserId, assignedUserId: person.assignedUserId, assignmentPreserved: true };
      }
      if (operation.earlyRoute && person.assignedUserId && person.assignedUserId !== operation.fubUserId) {
        throw new MockFubOperationError('definitive', 'owner_changed', 'Review the existing FUB owner.', 409);
      }
      if (hasOperation(person, operation.operationKey)) {
        return {
          previousUserId: person.assignedUserId,
          assignedUserId: person.assignedUserId ?? operation.fubUserId,
          tags: person.tags ?? [],
          assignedLenderId: person.assignedLenderId,
        };
      }
      await notify(input.behavior, 'assign_agent', 'before', operation.operationKey);
      const previousUserId = person.assignedUserId;
      person.assignedUserId = operation.fubUserId;
      if (operation.assignedLenderId) person.assignedLenderId = operation.assignedLenderId;
      person.tags = Array.from(new Set([...(person.tags ?? []), ...(operation.tags ?? [])]));
      person.operationKeys.push(operation.operationKey);
      await input.repository.save(person);
      await notify(input.behavior, 'assign_agent', 'after', operation.operationKey);
      return { previousUserId, assignedUserId: operation.fubUserId, tags: person.tags, assignedLenderId: person.assignedLenderId };
    },

    async populateFields(operation) {
      const person = await requiredPerson(
        input.repository,
        input.fixtureRunId,
        operation.personId,
      );
      const customEntries = Object.entries(operation.customFields ?? {})
        .filter(([key, value]) => isFubContactCustomField(key) && value.trim());
      if (operation.earlyRoute && (person.assignedUserId !== operation.expectedOwnerId ||
          customEntries.some(([key, value]) => person.fields[key]?.trim() && person.fields[key] !== value))) {
        throw new MockFubOperationError('definitive', 'conflict', 'Review the existing customer in FUB.', 409);
      }
      const customReceipt = (saved: MockFubPersonState) => operation.customFields
        ? { customFields: Object.fromEntries(customEntries.map(([key]) => [key, saved.fields[key]])) as FubContactCustomFields }
        : {};
      if (hasOperation(person, operation.operationKey)) {
        return { populated: [], preserved: [...Object.keys(operation.fields), ...customEntries.map(([key]) => key)], ...customReceipt(person), ...(operation.tags ? { tags: person.tags ?? [] } : {}) };
      }
      await notify(
        input.behavior,
        'populate_fields',
        'before',
        operation.operationKey,
      );
      const populated: string[] = [];
      const preserved: string[] = [];
      for (const [key, value] of Object.entries(operation.fields)) {
        if (operation.customFields && isFubContactCustomField(key)) continue;
        if (person.fields[key]?.trim()) {
          preserved.push(key);
        } else {
          person.fields[key] = value;
          populated.push(key);
        }
      }
      for (const [key, value] of customEntries) {
        if (person.fields[key] === value.trim()) {
          preserved.push(key);
        } else {
          person.fields[key] = value.trim();
          populated.push(key);
        }
      }
      if (operation.tags) person.tags = Array.from(new Set([...(person.tags ?? []), ...operation.tags]));
      person.operationKeys.push(operation.operationKey);
      const saved = await input.repository.save(person, operation.customFields);
      await notify(
        input.behavior,
        'populate_fields',
        'after',
        operation.operationKey,
      );
      return { populated, preserved, ...customReceipt(saved), ...(operation.tags ? { tags: saved.tags ?? [] } : {}) };
    },

    async addNote(operation) {
      const person = await requiredPerson(
        input.repository,
        input.fixtureRunId,
        operation.personId,
      );
      if (
        hasOperation(person, operation.operationKey) ||
        person.notes.some((note) => note.key === operation.note.key)
      ) {
        return { created: false };
      }
      await notify(input.behavior, 'add_note', 'before', operation.operationKey);
      person.notes.push({ ...operation.note, createdAt: now() });
      person.operationKeys.push(operation.operationKey);
      await input.repository.save(person);
      await notify(input.behavior, 'add_note', 'after', operation.operationKey);
      return { created: true };
    },

    async startAuditPlaybook(operation) {
      const person = await requiredPerson(input.repository, input.fixtureRunId, operation.personId);
      const existing = person.automationEnrollments?.find((enrollment) => enrollment.name === FUB_NEW_LEAD_AUDIT_PLAYBOOK);
      if (existing) {
        return { automationId: existing.automationId, enrollmentId: existing.id, name: existing.name, status: existing.status, alreadyStarted: true };
      }
      if (hasOperation(person, operation.operationKey)) {
        throw new Error('Mock FUB playbook receipt has no matching enrollment.');
      }
      await notify(input.behavior, 'start_automation', 'before', operation.operationKey);
      // Mock IDs are local fixture data and are never sent to the live FUB service.
      const enrollment: FubEnrollment = { id: person.personId, automationId: 1, name: FUB_NEW_LEAD_AUDIT_PLAYBOOK, status: 'running' };
      person.automationEnrollments = [...(person.automationEnrollments ?? []), enrollment];
      person.operationKeys.push(operation.operationKey);
      const saved = await input.repository.save(person);
      const confirmed = saved.automationEnrollments?.find((entry) => entry.name === FUB_NEW_LEAD_AUDIT_PLAYBOOK);
      if (!confirmed) throw new Error('Mock FUB playbook enrollment was not saved.');
      await notify(input.behavior, 'start_automation', 'after', operation.operationKey);
      return {
        automationId: confirmed.automationId,
        enrollmentId: confirmed.id,
        name: confirmed.name,
        status: confirmed.status,
        alreadyStarted: !saved.operationKeys.includes(operation.operationKey),
      };
    },
  };
}
