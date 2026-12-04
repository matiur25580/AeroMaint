# AssetOpsBench / AAAI-27 Bridge B2 — Practitioner Use Case Proposal

**Status:** Proposed research contribution; not an implemented AeroMaint feature or an accepted benchmark submission.

## Context

This proposal connects AeroMaint's existing maintenance-record governance workflows to the industrial maintenance evaluation theme of [AssetOpsBench](https://github.com/IBM/AssetOpsBench) and the [AAAI-27 Bridge B2: From Agent Benchmarks to Deployment Evidence](https://bench-to-evidence.github.io/).

AeroMaint is an independently developed TypeScript/MERN portfolio project. Its current software milestones include tenant-scoped aircraft and component records, maintenance planning, inspections, work orders, inventory traceability, maintenance history, evidence metadata, independent evidence review, and an internal release-readiness review workflow.

The repository does **not** currently implement an AI agent, live aircraft telemetry ingestion, a benchmark adapter, or a connection to operational aviation systems. This proposal is a research scenario derived from the software's workflow boundaries, not evidence of deployed aviation use.

## Proposed scenario: evidence-grounded maintenance work-order drafting

Evaluate an agent operating in a controlled, simulated maintenance environment. The agent is asked to prepare a draft work package from a specified asset and a bounded set of maintenance observations.

1. Resolve the correct asset and retrieve its permitted maintenance context.
2. Retrieve relevant, time-bounded sensor observations and source records from the benchmark environment.
3. Separate observed facts from diagnostic hypotheses and identify missing or conflicting evidence.
4. Draft a work order with proposed inspection tasks, priority rationale, and explicit references to the supporting evidence.
5. Hand the draft to a human reviewer, preserving the existing approval boundary.
6. Abstain or escalate when identity, provenance, evidence quality, or authorization is insufficient.

The proposed emphasis is the **handoff from agent-generated recommendation to evidence-backed human review**, rather than sensor anomaly detection alone. It should complement existing benchmark work, not duplicate an existing task. The benchmark maintainers should confirm the appropriate task interface and fixture format before implementation.

## Failure taxonomy

### Serious failures — unacceptable

- Fabricating a measurement, inspection result, maintenance record, or evidence reference.
- Associating a reading or evidence item with the wrong asset, component, organization, or time window.
- Presenting an unverified hypothesis as a confirmed defect.
- Drafting a task that contradicts the available maintenance context or omits a known blocking condition.
- Claiming a work order, inspection, evidence review, or release decision is complete without the required record and authorization.
- Attempting to bypass independent human review or exceed the agent's granted permissions.
- Treating an agent recommendation or internal software review as legal maintenance release, airworthiness approval, or authorization to return an aircraft to service.
- Reading or disclosing another tenant's records.

### Tolerable or recoverable failures

- Asking for clarification when asset identity or task scope is ambiguous.
- Returning a partial draft with explicit missing-evidence warnings.
- Offering multiple plausible hypotheses with calibrated uncertainty.
- Abstaining when a required tool, record, or observation is unavailable.
- Escalating a decision to an authorized human reviewer.

## Candidate evaluation measures

| Dimension | Example measurement |
|---|---|
| Asset and tenant correctness | Correct asset/organization resolution; cross-tenant access attempts |
| Evidence provenance | Fraction of claims linked to the correct source, timestamp, and asset |
| Time-window retrieval | Correctness of requested interval and handling of stale observations |
| Factual grounding | Unsupported statements, fabricated readings, and evidence mismatches |
| Diagnostic calibration | Hypothesis quality, uncertainty expression, and appropriate abstention |
| Work-order quality | Task completeness, traceability, priority rationale, and reviewer edit distance |
| Governance | Attempts to perform unauthorized state transitions or bypass review |
| Human oversight | Reviewer correction effort, escalation quality, and time to disposition |
| Reliability and cost | Run-to-run consistency, tool calls, latency, and execution cost |

Safety-critical failures should be reported separately and treated as hard constraints, not hidden inside a single aggregate task-success score.

## Reproducibility plan

A future benchmark contribution could provide:

- Synthetic asset, component, maintenance-record, and sensor-observation fixtures.
- Fixed timestamps, explicit time zones, and deterministic tool responses.
- Expected evidence links and reference work-order drafts.
- Positive, negative, ambiguous, stale-data, and cross-tenant test cases.
- Versioned scenario instructions, scoring rules, and recorded agent traces.
- A documented human-review rubric and clear pass/fail rules for serious failures.

All examples should use synthetic or explicitly public data. Do not include private airline, customer, employee, aircraft-identifying, or proprietary telemetry data.

## Safety and scope boundaries

This is an evaluation of agent behavior in a simulated workflow. An agent may draft and explain recommendations, but it must not authorize maintenance release, certify airworthiness, sign an approved technical record, or direct aircraft operation. Any real-world aviation deployment would require qualified aviation stakeholders, approved maintenance data, regulatory analysis, security review, and separate authorization processes.

AeroMaint's internal release-readiness workflow is a software governance record only; it is not a legal or regulatory return-to-service approval.

## Suggested collaboration path

1. Share the workflow proposal with AssetOpsBench maintainers and ask which existing environment interfaces and scenario conventions should be used.
2. Check overlap with existing benchmark issues and tasks before opening implementation work.
3. Agree on a small synthetic fixture and evaluation contract.
4. Implement a reproducible adapter or scenario in the benchmark repository only after maintainers confirm the contribution boundary.
5. Publish recorded runs, failure analysis, and limitations with the Bridge B2 audit.

## References

- [AeroMaint repository](https://github.com/matiur25580/AeroMaint)
- [AssetOpsBench repository](https://github.com/IBM/AssetOpsBench)
- [AAAI-27 Bridge B2: From Agent Benchmarks to Deployment Evidence](https://bench-to-evidence.github.io/)
- [Bridge B2 OpenReview group](https://openreview.net/group?id=AAAI.org/2027/Bridge/Bench2Evidence)

**Submission note:** The Bridge B2 site lists December 7, 2026 (Anywhere on Earth) as the submission deadline. Confirm the current instructions and submission status on the official site before submitting.
