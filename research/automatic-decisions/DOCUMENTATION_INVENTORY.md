# Опись ревизии каталога E2

Исходный коммит: `ac63721365b378d12161a599b5c1be10d0cc439f`. Всего 273 файлов. Проверка актуальности относится к структуре, пользовательским инструкциям и принадлежности документов; это не новая экспертиза всех математических утверждений или численных данных.

## Текущая опись

В каталоге 352 файла. Из исходных 273 в рабочей копии осталось 269. Поле `added` включает пять файлов реорганизации и 78 последующих дополнений. Таблица ниже фиксирует решения исходной ревизии.

Два эталонных скрипта получили дополнительные проверки после ревизии. Для них проверяются и исходные версии, и конкретные версии из истории Git.

- `reference/dynamics_p2_reference.py` в ревизии `6dcd4d70` проверяет состав окон FIFO и момент получения наблюдений.
- `reference/queue_full_p2_reference.py` в ревизии `c446e1f5` сверяет долю своевременных правильных решений.

Из корня репозитория запустите `python research/automatic-decisions/reorganization/verify_documentation.py`. Проверка читает зафиксированное дерево HEAD и требует доступной истории Git.

| Категория | Количество |
|---|---:|
| historical_scientific_evidence | 39 |
| scientific_data_or_plan | 54 |
| stage_methodology | 94 |
| current_guide | 1 |
| obsolete | 4 |
| verification_or_research_utility | 6 |
| independent_reference | 58 |
| reference_fixture | 1 |
| historical_reorganization_protocol | 11 |
| frozen_integrity_evidence | 5 |

Действующее руководство — [E2_GUIDE.md](E2_GUIDE.md), маршруты — [README.md](README.md), открытые вопросы и закреплённые архивные планы — [E2_RESEARCH_STATUS.md](E2_RESEARCH_STATUS.md). Полная машиночитаемая опись фиксирует исходные Git blob SHA, размер и решение для каждого файла. `update_context` означает актуализацию интерфейсной части с сохранением исторической методики, `preserve_document` — документ конкретного этапа, не инструкция к текущему интерфейсу, `preserve_blob` — запрет изменения данных/эталона в данной документационной ревизии.

| Файл | Категория | Решение |
|---|---|---|
| [E2_22_23_ACCEPTANCE_REPORT.md](E2_22_23_ACCEPTANCE_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_36_44_COMPLETION_REPORT.md](E2_36_44_COMPLETION_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_36_44_COMPLETION_RESULTS.json](E2_36_44_COMPLETION_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_50_CONFIRMATION_PLAN.json](E2_50_CONFIRMATION_PLAN.json) | scientific_data_or_plan | preserve_blob |
| [E2_50_FIELD_MANIFEST.template.json](E2_50_FIELD_MANIFEST.template.json) | scientific_data_or_plan | preserve_blob |
| [E2_50_FIRST_CAMPAIGN_REPLAY.json](E2_50_FIRST_CAMPAIGN_REPLAY.json) | scientific_data_or_plan | preserve_blob |
| [E2_50_PROTOCOL.md](E2_50_PROTOCOL.md) | historical_scientific_evidence | preserve_document |
| [E2_ACCEPTANCE.md](E2_ACCEPTANCE.md) | historical_scientific_evidence | preserve_document |
| [E2_ACQUISITION_QUEUE.md](E2_ACQUISITION_QUEUE.md) | stage_methodology | preserve_document |
| [E2_ADMISSION_PILOT_SUMMARY.json](E2_ADMISSION_PILOT_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_ADMISSION_RESPONSE_METHOD.md](E2_ADMISSION_RESPONSE_METHOD.md) | stage_methodology | preserve_document |
| [E2_ADMISSION_RESPONSE_SUMMARY.json](E2_ADMISSION_RESPONSE_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_AUDITED_DEPENDENCE.md](E2_AUDITED_DEPENDENCE.md) | stage_methodology | preserve_document |
| [E2_AUDITED_PILOT_REPORT.md](E2_AUDITED_PILOT_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_BATCH.md](E2_BATCH.md) | stage_methodology | update_context |
| [E2_BATCH_ARCHIVE.md](E2_BATCH_ARCHIVE.md) | stage_methodology | update_context |
| [E2_CAMPAIGN_PLAN.md](E2_CAMPAIGN_PLAN.md) | stage_methodology | preserve_document |
| [E2_CAMPAIGN_REPORT.md](E2_CAMPAIGN_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_CAMPAIGN_RESULTS.json](E2_CAMPAIGN_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_COMPLETION_PILOT_REPORT.md](E2_COMPLETION_PILOT_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_CONTINUOUS_MINIMAX.md](E2_CONTINUOUS_MINIMAX.md) | stage_methodology | preserve_document |
| [E2_CONTROLLED_POMDP.md](E2_CONTROLLED_POMDP.md) | stage_methodology | preserve_document |
| [E2_CONTROLLED_POMDP_ACCEPTANCE.md](E2_CONTROLLED_POMDP_ACCEPTANCE.md) | historical_scientific_evidence | preserve_document |
| [E2_DEPENDENCE_IDENTIFICATION.md](E2_DEPENDENCE_IDENTIFICATION.md) | stage_methodology | update_context |
| [E2_DEPENDENT_SOURCES.md](E2_DEPENDENT_SOURCES.md) | stage_methodology | preserve_document |
| [E2_DETECTOR_ACCEPTANCE_REPORT.md](E2_DETECTOR_ACCEPTANCE_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_DETECTOR_COMPARISON.md](E2_DETECTOR_COMPARISON.md) | stage_methodology | preserve_document |
| [E2_DETECTOR_PILOT_RESULTS.json](E2_DETECTOR_PILOT_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_DYNAMICS_P0.md](E2_DYNAMICS_P0.md) | stage_methodology | preserve_document |
| [E2_DYNAMICS_P1.md](E2_DYNAMICS_P1.md) | stage_methodology | preserve_document |
| [E2_DYNAMICS_P2.md](E2_DYNAMICS_P2.md) | stage_methodology | preserve_document |
| [E2_DYNAMICS_P2_CONFIRM_CELL.json](E2_DYNAMICS_P2_CONFIRM_CELL.json) | scientific_data_or_plan | preserve_blob |
| [E2_DYNAMICS_P2_CONTRAST_PILOT.json](E2_DYNAMICS_P2_CONTRAST_PILOT.json) | scientific_data_or_plan | preserve_blob |
| [E2_DYNAMICS_P2_PILOT.json](E2_DYNAMICS_P2_PILOT.json) | scientific_data_or_plan | preserve_blob |
| [E2_EQUAL_WORK_ACCEPTANCE.md](E2_EQUAL_WORK_ACCEPTANCE.md) | historical_scientific_evidence | preserve_document |
| [E2_EQUAL_WORK_MC.md](E2_EQUAL_WORK_MC.md) | stage_methodology | preserve_document |
| [E2_EVENT_CERTIFICATES_METHOD.md](E2_EVENT_CERTIFICATES_METHOD.md) | stage_methodology | preserve_document |
| [E2_EVENT_PILOT_SUMMARY.json](E2_EVENT_PILOT_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_EVENT_STRUCTURE.md](E2_EVENT_STRUCTURE.md) | stage_methodology | preserve_document |
| [E2_EXACT_INTERACTION_METHOD.md](E2_EXACT_INTERACTION_METHOD.md) | stage_methodology | preserve_document |
| [E2_EXACT_INTERACTION_PILOT_SUMMARY.json](E2_EXACT_INTERACTION_PILOT_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_EXTERNAL_VALIDATION.md](E2_EXTERNAL_VALIDATION.md) | stage_methodology | update_context |
| [E2_FINAL_VERIFICATION.md](E2_FINAL_VERIFICATION.md) | stage_methodology | update_context |
| [E2_FIXED_SCENARIOS.md](E2_FIXED_SCENARIOS.md) | stage_methodology | preserve_document |
| [E2_GENERAL_P0.md](E2_GENERAL_P0.md) | stage_methodology | update_context |
| [E2_GENERAL_P1.md](E2_GENERAL_P1.md) | stage_methodology | update_context |
| [E2_GENERAL_P2.md](E2_GENERAL_P2.md) | stage_methodology | update_context |
| [E2_GENERAL_SYMMETRIC_AND_LOCAL.md](E2_GENERAL_SYMMETRIC_AND_LOCAL.md) | stage_methodology | preserve_document |
| [E2_GRAPH_DEPENDENCE.md](E2_GRAPH_DEPENDENCE.md) | stage_methodology | preserve_document |
| [E2_GUIDE.md](E2_GUIDE.md) | current_guide | update |
| [E2_HEADLESS.md](E2_HEADLESS.md) | stage_methodology | preserve_document |
| [E2_HETEROGENEOUS_DESIGN.md](E2_HETEROGENEOUS_DESIGN.md) | stage_methodology | preserve_document |
| [E2_HIERARCHY_METHOD.md](E2_HIERARCHY_METHOD.md) | stage_methodology | preserve_document |
| [E2_HIERARCHY_PILOT_SUMMARY.json](E2_HIERARCHY_PILOT_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_HIGHER_ORDER_MONITOR.md](E2_HIGHER_ORDER_MONITOR.md) | stage_methodology | preserve_document |
| [E2_INDIVIDUAL_MAR.md](E2_INDIVIDUAL_MAR.md) | stage_methodology | update_context |
| [E2_INTERACTION.md](E2_INTERACTION.md) | stage_methodology | preserve_document |
| [E2_INTERACTION_PILOT_SUMMARY.json](E2_INTERACTION_PILOT_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_INTERACTION_REGIONS.md](E2_INTERACTION_REGIONS.md) | stage_methodology | preserve_document |
| [E2_INTERSECTION_LP.md](E2_INTERSECTION_LP.md) | stage_methodology | preserve_document |
| [E2_INTERSECTION_RECOVERY_REPORT.md](E2_INTERSECTION_RECOVERY_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_IOT23_ACCEPTANCE.md](E2_IOT23_ACCEPTANCE.md) | historical_scientific_evidence | preserve_document |
| [E2_IOT23_PROTOCOL.md](E2_IOT23_PROTOCOL.md) | historical_scientific_evidence | preserve_document |
| [E2_IOT23_RESULTS.json](E2_IOT23_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_JOINT_DEADLINE_ACCEPTANCE.md](E2_JOINT_DEADLINE_ACCEPTANCE.md) | historical_scientific_evidence | preserve_document |
| [E2_JOINT_DEADLINE_QUEUE.md](E2_JOINT_DEADLINE_QUEUE.md) | stage_methodology | preserve_document |
| [E2_JOINT_INTERACTION_METHOD.md](E2_JOINT_INTERACTION_METHOD.md) | stage_methodology | preserve_document |
| [E2_JOINT_INTERSECTION.md](E2_JOINT_INTERSECTION.md) | stage_methodology | preserve_document |
| [E2_JOINT_OBSERVED_SHIFT.md](E2_JOINT_OBSERVED_SHIFT.md) | stage_methodology | preserve_document |
| [E2_JOINT_SAFE_METHOD.md](E2_JOINT_SAFE_METHOD.md) | stage_methodology | preserve_document |
| [E2_LATENT_GLOBAL.md](E2_LATENT_GLOBAL.md) | stage_methodology | preserve_document |
| [E2_LATENT_LP.md](E2_LATENT_LP.md) | stage_methodology | preserve_document |
| [E2_LOCAL_BACKEND.md](E2_LOCAL_BACKEND.md) | stage_methodology | update_context |
| [E2_LOCAL_BACKEND_ACCEPTANCE.md](E2_LOCAL_BACKEND_ACCEPTANCE.md) | historical_scientific_evidence | preserve_document |
| [E2_LOCAL_SCALING_RESULTS.json](E2_LOCAL_SCALING_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_LONG_POMDP_METHOD.md](E2_LONG_POMDP_METHOD.md) | stage_methodology | preserve_document |
| [E2_LONG_POMDP_REPORT.md](E2_LONG_POMDP_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_LONG_POMDP_RESULTS.json](E2_LONG_POMDP_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_LYAPUNOV_P0.md](E2_LYAPUNOV_P0.md) | stage_methodology | update_context |
| [E2_LYAPUNOV_P1.md](E2_LYAPUNOV_P1.md) | stage_methodology | update_context |
| [E2_LYAPUNOV_P2.md](E2_LYAPUNOV_P2.md) | stage_methodology | update_context |
| [E2_METHODS.md](E2_METHODS.md) | stage_methodology | update_context |
| [E2_MNAR_TRANSPORT_METHOD.md](E2_MNAR_TRANSPORT_METHOD.md) | stage_methodology | preserve_document |
| [E2_MONITOR_PILOT_REPORT.md](E2_MONITOR_PILOT_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_MONITOR_PILOT_RESULTS.json](E2_MONITOR_PILOT_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_MONITOR_STATISTICS.md](E2_MONITOR_STATISTICS.md) | stage_methodology | preserve_document |
| [E2_MULTIFACTOR_BATCH.md](E2_MULTIFACTOR_BATCH.md) | stage_methodology | preserve_document |
| [E2_MULTISCALE_ADAPTATION.md](E2_MULTISCALE_ADAPTATION.md) | stage_methodology | preserve_document |
| [E2_MULTI_RARE_METHOD.md](E2_MULTI_RARE_METHOD.md) | stage_methodology | preserve_document |
| [E2_MULTI_RARE_REPORT.md](E2_MULTI_RARE_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_MULTI_RARE_RESULTS.json](E2_MULTI_RARE_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/ac63721365b378d12161a599b5c1be10d0cc439f/research/automatic-decisions/E2_NEXT_ROADMAP.md) | obsolete | remove_current_copy |
| [E2_NSGA2.md](E2_NSGA2.md) | stage_methodology | preserve_document |
| [E2_OBSERVED_KL.md](E2_OBSERVED_KL.md) | stage_methodology | preserve_document |
| [E2_OBSERVED_LAW.md](E2_OBSERVED_LAW.md) | stage_methodology | preserve_document |
| [E2_OPERATORS.md](E2_OPERATORS.md) | stage_methodology | preserve_document |
| [E2_OPERATOR_PILOT_REPORT.md](E2_OPERATOR_PILOT_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_OPERATOR_PILOT_RESULTS.json](E2_OPERATOR_PILOT_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_OPTIMIZATION_P0.md](E2_OPTIMIZATION_P0.md) | stage_methodology | preserve_document |
| [E2_OPTIMIZATION_P1.md](E2_OPTIMIZATION_P1.md) | stage_methodology | update_context |
| [E2_OPTIMIZATION_P2.md](E2_OPTIMIZATION_P2.md) | stage_methodology | preserve_document |
| [E2_OPTIMIZATION_P2_CAMPAIGN.md](E2_OPTIMIZATION_P2_CAMPAIGN.md) | historical_scientific_evidence | preserve_document |
| [E2_OPTIMIZATION_P2_FULL_REPORT.md](E2_OPTIMIZATION_P2_FULL_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_OPTIMIZATION_P2_PILOT_REPORT.md](E2_OPTIMIZATION_P2_PILOT_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_PAIRED_INTERACTION_METHOD.md](E2_PAIRED_INTERACTION_METHOD.md) | stage_methodology | preserve_document |
| [E2_PAIRED_INTERACTION_SUMMARY.json](E2_PAIRED_INTERACTION_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_PARTIAL_ADMISSION_METHOD.md](E2_PARTIAL_ADMISSION_METHOD.md) | stage_methodology | preserve_document |
| [E2_PARTIAL_ADMISSION_SUMMARY.json](E2_PARTIAL_ADMISSION_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_PATTERNS.md](E2_PATTERNS.md) | stage_methodology | update_context |
| [E2_PAYBACK.md](E2_PAYBACK.md) | stage_methodology | preserve_document |
| [E2_PILOT_TILT_POLYNOMIAL.md](E2_PILOT_TILT_POLYNOMIAL.md) | stage_methodology | preserve_document |
| [E2_POMDP.md](E2_POMDP.md) | stage_methodology | preserve_document |
| [E2_POMDP_PILOT_REPORT.md](E2_POMDP_PILOT_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_POMDP_PILOT_RESULTS.json](E2_POMDP_PILOT_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_PRIOR_PILOT_SUMMARY.json](E2_PRIOR_PILOT_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_PRIOR_SHIFT_METHOD.md](E2_PRIOR_SHIFT_METHOD.md) | stage_methodology | preserve_document |
| [E2_PROSPECTIVE_PATTERNS.md](E2_PROSPECTIVE_PATTERNS.md) | stage_methodology | update_context |
| [E2_QUEUE_P0.md](E2_QUEUE_P0.md) | stage_methodology | preserve_document |
| [E2_QUEUE_P1.md](E2_QUEUE_P1.md) | stage_methodology | preserve_document |
| [E2_QUEUE_P2A_CONFIRM.json](E2_QUEUE_P2A_CONFIRM.json) | scientific_data_or_plan | preserve_blob |
| [E2_QUEUE_P2A_RESULTS.json](E2_QUEUE_P2A_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_QUEUE_P2A_RESULTS.md](E2_QUEUE_P2A_RESULTS.md) | historical_scientific_evidence | preserve_document |
| [E2_QUEUE_P2BC_AUDIT.json](E2_QUEUE_P2BC_AUDIT.json) | scientific_data_or_plan | preserve_blob |
| [E2_QUEUE_P2BC_RESULTS.json](E2_QUEUE_P2BC_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_QUEUE_P2BC_RESULTS.md](E2_QUEUE_P2BC_RESULTS.md) | historical_scientific_evidence | preserve_document |
| [E2_QUEUE_P2_AUDIT.md](E2_QUEUE_P2_AUDIT.md) | historical_scientific_evidence | preserve_document |
| [E2_QUEUE_P2_FINAL_PROTOCOL.md](E2_QUEUE_P2_FINAL_PROTOCOL.md) | historical_scientific_evidence | preserve_document |
| [E2_QUEUE_P2_HYSTERESIS.json](E2_QUEUE_P2_HYSTERESIS.json) | scientific_data_or_plan | preserve_blob |
| [E2_QUEUE_P2_HYSTERESIS.md](E2_QUEUE_P2_HYSTERESIS.md) | historical_scientific_evidence | preserve_document |
| [E2_QUEUE_P2_PROTOCOL.md](E2_QUEUE_P2_PROTOCOL.md) | historical_scientific_evidence | preserve_document |
| [E2_QUEUE_P2_RESERVE.json](E2_QUEUE_P2_RESERVE.json) | scientific_data_or_plan | preserve_blob |
| [E2_QUEUE_P2_RESERVE.md](E2_QUEUE_P2_RESERVE.md) | historical_scientific_evidence | preserve_document |
| [E2_RECOVERY_V6.md](E2_RECOVERY_V6.md) | stage_methodology | preserve_document |
| [E2_REPEATED_QUERY_RESERVE.md](E2_REPEATED_QUERY_RESERVE.md) | stage_methodology | preserve_document |
| [E2_RESIDUAL_GLOBAL.md](E2_RESIDUAL_GLOBAL.md) | stage_methodology | preserve_document |
| [E2_RESOURCE_POMDP.md](E2_RESOURCE_POMDP.md) | stage_methodology | preserve_document |
| [E2_RESOURCE_POMDP_ACCEPTANCE.md](E2_RESOURCE_POMDP_ACCEPTANCE.md) | historical_scientific_evidence | preserve_document |
| [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/ac63721365b378d12161a599b5c1be10d0cc439f/research/automatic-decisions/E2_ROADMAP.md) | obsolete | remove_current_copy |
| [E2_ROBUSTNESS_P0.md](E2_ROBUSTNESS_P0.md) | stage_methodology | preserve_document |
| [E2_ROBUSTNESS_P1.md](E2_ROBUSTNESS_P1.md) | stage_methodology | preserve_document |
| [E2_ROBUSTNESS_P2.md](E2_ROBUSTNESS_P2.md) | stage_methodology | preserve_document |
| [E2_ROBUST_JOINT_QUEUE_METHOD.md](E2_ROBUST_JOINT_QUEUE_METHOD.md) | stage_methodology | preserve_document |
| [E2_ROBUST_JOINT_QUEUE_REPORT.md](E2_ROBUST_JOINT_QUEUE_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_ROBUST_JOINT_QUEUE_RESULTS.json](E2_ROBUST_JOINT_QUEUE_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_ROBUST_SOURCES_METHOD.md](E2_ROBUST_SOURCES_METHOD.md) | stage_methodology | preserve_document |
| [E2_ROBUST_VOI_METHOD.md](E2_ROBUST_VOI_METHOD.md) | stage_methodology | preserve_document |
| [E2_ROBUST_VOI_REPORT.md](E2_ROBUST_VOI_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_ROBUST_VOI_RESULTS.json](E2_ROBUST_VOI_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_SAFE_DECISION_METHOD.md](E2_SAFE_DECISION_METHOD.md) | stage_methodology | preserve_document |
| [E2_SAFE_PILOT_REPORT.md](E2_SAFE_PILOT_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_SAFE_STRUCTURE_METHOD.md](E2_SAFE_STRUCTURE_METHOD.md) | stage_methodology | preserve_document |
| [E2_SAFE_STRUCTURE_PILOT_REPORT.md](E2_SAFE_STRUCTURE_PILOT_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_SAFE_STRUCTURE_PILOT_RESULTS.json](E2_SAFE_STRUCTURE_PILOT_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_SCALING.md](E2_SCALING.md) | stage_methodology | preserve_document |
| [E2_SELECTIVE_MONITOR.md](E2_SELECTIVE_MONITOR.md) | stage_methodology | preserve_document |
| [E2_SELECTIVE_STRUCTURE_AUDIT.md](E2_SELECTIVE_STRUCTURE_AUDIT.md) | historical_scientific_evidence | preserve_document |
| [E2_SENSITIVITY_P0.md](E2_SENSITIVITY_P0.md) | stage_methodology | preserve_document |
| [E2_SENSITIVITY_P1.md](E2_SENSITIVITY_P1.md) | stage_methodology | preserve_document |
| [E2_SENSITIVITY_P2.md](E2_SENSITIVITY_P2.md) | stage_methodology | preserve_document |
| [E2_SEQUENTIAL_ADMISSION_METHOD.md](E2_SEQUENTIAL_ADMISSION_METHOD.md) | stage_methodology | preserve_document |
| [E2_SEQUENTIAL_STRUCTURE.md](E2_SEQUENTIAL_STRUCTURE.md) | stage_methodology | preserve_document |
| [E2_SOURCE_PILOT_SUMMARY.json](E2_SOURCE_PILOT_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_SPLITTING.md](E2_SPLITTING.md) | stage_methodology | preserve_document |
| [E2_STABILITY_UI.md](https://github.com/kadet-ilia/IMAS-lab/blob/ac63721365b378d12161a599b5c1be10d0cc439f/research/automatic-decisions/E2_STABILITY_UI.md) | obsolete | remove_current_copy |
| [E2_STRUCTURE.md](E2_STRUCTURE.md) | stage_methodology | preserve_document |
| [E2_STRUCTURE_BENCHMARK.md](E2_STRUCTURE_BENCHMARK.md) | stage_methodology | preserve_document |
| [E2_STRUCTURE_ECONOMICS.md](E2_STRUCTURE_ECONOMICS.md) | stage_methodology | preserve_document |
| [E2_STRUCTURE_ECONOMICS_ACCEPTANCE.md](E2_STRUCTURE_ECONOMICS_ACCEPTANCE.md) | historical_scientific_evidence | preserve_document |
| [E2_STRUCTURE_PILOT_REPORT.md](E2_STRUCTURE_PILOT_REPORT.md) | historical_scientific_evidence | preserve_document |
| [E2_STRUCTURE_PILOT_RESULTS.json](E2_STRUCTURE_PILOT_RESULTS.json) | scientific_data_or_plan | preserve_blob |
| [E2_TENSOR_INTERACTION_METHOD.md](E2_TENSOR_INTERACTION_METHOD.md) | stage_methodology | preserve_document |
| [E2_TENSOR_PILOT_SUMMARY.json](E2_TENSOR_PILOT_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_TENSOR_REFINED_SUMMARY.json](E2_TENSOR_REFINED_SUMMARY.json) | scientific_data_or_plan | preserve_blob |
| [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/ac63721365b378d12161a599b5c1be10d0cc439f/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) | obsolete | remove_current_copy |
| [E2_TRIPLE_CONTRAST.md](E2_TRIPLE_CONTRAST.md) | stage_methodology | preserve_document |
| [E2_TRIPLE_CONTRAST_REPORT.md](E2_TRIPLE_CONTRAST_REPORT.md) | historical_scientific_evidence | preserve_document |
| [interaction_exact.py](interaction_exact.py) | verification_or_research_utility | preserve_blob |
| [iot23_external_plan.json](iot23_external_plan.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-0.json](optimization-p2-full-0.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-16.json](optimization-p2-full-16.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-20.json](optimization-p2-full-20.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-24.json](optimization-p2-full-24.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-28.json](optimization-p2-full-28.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-32.json](optimization-p2-full-32.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-40.json](optimization-p2-full-40.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-48.json](optimization-p2-full-48.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-56.json](optimization-p2-full-56.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-8.json](optimization-p2-full-8.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-full-summary.json](optimization-p2-full-summary.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-pilot-0.json](optimization-p2-pilot-0.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-pilot-1.json](optimization-p2-pilot-1.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-pilot-2.json](optimization-p2-pilot-2.json) | scientific_data_or_plan | preserve_blob |
| [optimization-p2-pilot-3.json](optimization-p2-pilot-3.json) | scientific_data_or_plan | preserve_blob |
| [reference/adaptive_replay.py](reference/adaptive_replay.py) | independent_reference | preserve_blob |
| [reference/admission_response_reference.py](reference/admission_response_reference.py) | independent_reference | preserve_blob |
| [reference/audit_external_report.py](reference/audit_external_report.py) | independent_reference | preserve_blob |
| [reference/audited_reference.py](reference/audited_reference.py) | independent_reference | preserve_blob |
| [reference/controlled_pomdp.py](reference/controlled_pomdp.py) | independent_reference | preserve_blob |
| [reference/convert_external_csv.py](reference/convert_external_csv.py) | independent_reference | preserve_blob |
| [reference/detector_comparison.py](reference/detector_comparison.py) | independent_reference | preserve_blob |
| [reference/detector_pilot_summary.py](reference/detector_pilot_summary.py) | independent_reference | preserve_blob |
| [reference/dynamics_p2_fixture.json](reference/dynamics_p2_fixture.json) | reference_fixture | preserve_blob |
| [reference/dynamics_p2_reference.py](reference/dynamics_p2_reference.py) | independent_reference | preserve_blob |
| [reference/dynamics_reference.py](reference/dynamics_reference.py) | independent_reference | preserve_blob |
| [reference/equal_work_mc.py](reference/equal_work_mc.py) | independent_reference | preserve_blob |
| [reference/event_certificates_reference.py](reference/event_certificates_reference.py) | independent_reference | preserve_blob |
| [reference/exact_interaction_reference.py](reference/exact_interaction_reference.py) | independent_reference | preserve_blob |
| [reference/experiment.py](reference/experiment.py) | independent_reference | preserve_blob |
| [reference/extended_reference.py](reference/extended_reference.py) | independent_reference | preserve_blob |
| [reference/extra_checks.py](reference/extra_checks.py) | independent_reference | preserve_blob |
| [reference/final_campaign_audit.py](reference/final_campaign_audit.py) | independent_reference | preserve_blob |
| [reference/final_campaign_merge.py](reference/final_campaign_merge.py) | independent_reference | preserve_blob |
| [reference/final_plan_audit.py](reference/final_plan_audit.py) | independent_reference | preserve_blob |
| [reference/generate_fixtures.py](reference/generate_fixtures.py) | independent_reference | preserve_blob |
| [reference/heterogeneous_replay.py](reference/heterogeneous_replay.py) | independent_reference | preserve_blob |
| [reference/hierarchy_reference.py](reference/hierarchy_reference.py) | independent_reference | preserve_blob |
| [reference/individual_missing.py](reference/individual_missing.py) | independent_reference | preserve_blob |
| [reference/interaction_campaign.py](reference/interaction_campaign.py) | independent_reference | preserve_blob |
| [reference/interaction_reference.py](reference/interaction_reference.py) | independent_reference | preserve_blob |
| [reference/joint_deadline_queue.py](reference/joint_deadline_queue.py) | independent_reference | preserve_blob |
| [reference/joint_interaction_reference.py](reference/joint_interaction_reference.py) | independent_reference | preserve_blob |
| [reference/joint_safe_reference.py](reference/joint_safe_reference.py) | independent_reference | preserve_blob |
| [reference/late_reference.py](reference/late_reference.py) | independent_reference | preserve_blob |
| [reference/long_pomdp_reference.py](reference/long_pomdp_reference.py) | independent_reference | preserve_blob |
| [reference/lyapunov_reference.py](reference/lyapunov_reference.py) | independent_reference | preserve_blob |
| [reference/mnar_transport_reference.py](reference/mnar_transport_reference.py) | independent_reference | preserve_blob |
| [reference/multi_rare_reference.py](reference/multi_rare_reference.py) | independent_reference | preserve_blob |
| [reference/next_reference.py](reference/next_reference.py) | independent_reference | preserve_blob |
| [reference/paired_interaction_reference.py](reference/paired_interaction_reference.py) | independent_reference | preserve_blob |
| [reference/partial_admission_reference.py](reference/partial_admission_reference.py) | independent_reference | preserve_blob |
| [reference/prepare_iot23.py](reference/prepare_iot23.py) | independent_reference | preserve_blob |
| [reference/prior_shift_reference.py](reference/prior_shift_reference.py) | independent_reference | preserve_blob |
| [reference/queue_full_p2_reference.py](reference/queue_full_p2_reference.py) | independent_reference | preserve_blob |
| [reference/queue_p2_reference.py](reference/queue_p2_reference.py) | independent_reference | preserve_blob |
| [reference/requirements.txt](reference/requirements.txt) | independent_reference | preserve_blob |
| [reference/resource_pomdp.py](reference/resource_pomdp.py) | independent_reference | preserve_blob |
| [reference/robust_joint_queue_reference.py](reference/robust_joint_queue_reference.py) | independent_reference | preserve_blob |
| [reference/robust_sources_reference.py](reference/robust_sources_reference.py) | independent_reference | preserve_blob |
| [reference/robust_voi_reference.py](reference/robust_voi_reference.py) | independent_reference | preserve_blob |
| [reference/robustness_p0_reference.py](reference/robustness_p0_reference.py) | independent_reference | preserve_blob |
| [reference/run_e2_verification.py](reference/run_e2_verification.py) | independent_reference | preserve_blob |
| [reference/safe_decision_reference.py](reference/safe_decision_reference.py) | independent_reference | preserve_blob |
| [reference/safe_structure_reference.py](reference/safe_structure_reference.py) | independent_reference | preserve_blob |
| [reference/selective_monitor.py](reference/selective_monitor.py) | independent_reference | preserve_blob |
| [reference/sequential_admission_reference.py](reference/sequential_admission_reference.py) | independent_reference | preserve_blob |
| [reference/stability_p2_reference.py](reference/stability_p2_reference.py) | independent_reference | preserve_blob |
| [reference/strict_admission_reference.py](reference/strict_admission_reference.py) | independent_reference | preserve_blob |
| [reference/structure_economics.py](reference/structure_economics.py) | independent_reference | preserve_blob |
| [reference/structure_front.py](reference/structure_front.py) | independent_reference | preserve_blob |
| [reference/tensor_interaction_reference.py](reference/tensor_interaction_reference.py) | independent_reference | preserve_blob |
| [reference/verification_browser.py](reference/verification_browser.py) | independent_reference | preserve_blob |
| [reference/verify_iot23_replay.py](reference/verify_iot23_replay.py) | independent_reference | preserve_blob |
| [reorganization/R0_CLOSURE.md](reorganization/R0_CLOSURE.md) | historical_reorganization_protocol | preserve_document |
| [reorganization/R0_INVENTORY.md](reorganization/R0_INVENTORY.md) | historical_reorganization_protocol | preserve_document |
| [reorganization/R1_CORE.md](reorganization/R1_CORE.md) | historical_reorganization_protocol | preserve_document |
| [reorganization/R1_TARGETED_VERIFICATION.md](reorganization/R1_TARGETED_VERIFICATION.md) | historical_reorganization_protocol | preserve_document |
| [reorganization/R2_AUTONOMOUS.md](reorganization/R2_AUTONOMOUS.md) | historical_reorganization_protocol | preserve_document |
| [reorganization/R3_SIX_AREAS.md](reorganization/R3_SIX_AREAS.md) | historical_reorganization_protocol | preserve_document |
| [reorganization/R4_PRESENTATION.md](reorganization/R4_PRESENTATION.md) | historical_reorganization_protocol | update_context |
| [reorganization/R5_1_P0.md](reorganization/R5_1_P0.md) | historical_reorganization_protocol | preserve_document |
| [reorganization/R5_1_P1.md](reorganization/R5_1_P1.md) | historical_reorganization_protocol | preserve_document |
| [reorganization/R5_1_P2.md](reorganization/R5_1_P2.md) | historical_reorganization_protocol | preserve_document |
| [reorganization/R5_ACCEPTANCE.md](reorganization/R5_ACCEPTANCE.md) | historical_reorganization_protocol | update_context |
| [reorganization/baseline.json](reorganization/baseline.json) | frozen_integrity_evidence | preserve_blob |
| [reorganization/index_r0_sources.py](reorganization/index_r0_sources.py) | verification_or_research_utility | preserve_blob |
| [reorganization/r0-integrity.json](reorganization/r0-integrity.json) | frozen_integrity_evidence | preserve_blob |
| [reorganization/r1-targeted-evidence.json](reorganization/r1-targeted-evidence.json) | frozen_integrity_evidence | preserve_blob |
| [reorganization/r3-structural-evidence.json](reorganization/r3-structural-evidence.json) | frozen_integrity_evidence | preserve_blob |
| [reorganization/r5-executed-evidence.json](reorganization/r5-executed-evidence.json) | frozen_integrity_evidence | preserve_blob |
| [reorganization/r5_evidence.py](reorganization/r5_evidence.py) | verification_or_research_utility | preserve_blob |
| [reorganization/verify_p2_registry.py](reorganization/verify_p2_registry.py) | verification_or_research_utility | preserve_blob |
| [reorganization/verify_r0.py](reorganization/verify_r0.py) | verification_or_research_utility | preserve_blob |
| [reorganization/verify_r5.py](reorganization/verify_r5.py) | verification_or_research_utility | preserve_blob |

Изменения существующего научного протокола не являются повторной приёмкой. Для восстановления удалённой исторической копии: `git show ac63721365b378d12161a599b5c1be10d0cc439f:research/automatic-decisions/<имя>`.
