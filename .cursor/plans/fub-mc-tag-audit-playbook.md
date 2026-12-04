# FUB MC tag and new-lead audit playbook

1. Verify the intake field containing the original MC acronym, the exact automation, and the receiver's accepted tag and automation operations.
2. Preserve the raw MC acronym as a tag alongside AFCLead for the requested handoff routes, retaining existing reengagement behavior and routing tags according to the user's scope.
3. Extend the FUB receiver's tag allowlist narrowly to accept validated MC acronyms on a companion preview branch.
4. Start the exact new-lead audit playbook after a successful normal handoff, recording its confirmed enrollment and sharing the existing manual-start reservation so retries and concurrent starts do not duplicate it.
5. Test tag selection, route scope, playbook selection, repeat/partial/uncertain sends, and production builds. Keep the changes on preview branches without deploying or merging.
