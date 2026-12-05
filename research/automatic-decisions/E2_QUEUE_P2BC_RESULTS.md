# E2 P2b/c: frozen synthetic campaign
Source c0e18f7b04bac7e205fb4d700430c3235d1b6d5d. Executed production functions and the dependencies used by these paths in isolated JavaScript (not full Node ESM/browser). Pilot 12; confirmation 64 independent replication blocks, 16 cells, nine policies; network four cells. Common random numbers within blocks; counts across policies are not independent. Bounds are finite-scenario model bounds only. No operational approval.

Counts: {"units":1472,"coupledBlocks":1216,"policyTrajectories":10944,"networkTrajectories":256,"coupledUniqueCellArrivals":74992,"policyOutcomes":674928,"networkArrivals":122514,"unsafe":0,"incompleteGroups":0,"unknownGates":0,"networkMaxAreaResidual":3.907985046680551e-15,"networkMaxBalance":0,"networkRefInside":36,"networkRefTotal":36}.

## Confirmation hypotheses
- priority: mean 0.0037194246982339713, simultaneous approximate Student interval [0.000969489418119127,0.006469359978348816], Hoeffding lower -0.3945257029882916, confirmed false.
- feedback: mean 0.012469155359937, simultaneous approximate Student interval [0.009237408576147188,0.01570090214372681], Hoeffding lower -0.3857759723265886, confirmed false.
- deadline: mean 0.03571091452104112, simultaneous approximate Student interval [0.031977607030065365,0.03944422201201688], Hoeffding lower -0.36253421316548445, confirmed false.
- reserve: mean 0.010269090473962019, simultaneous approximate Student interval [0.008332995571544408,0.01220518537637963], Hoeffding lower -0.3879760372125636, confirmed false.

## Finite robust domain
- fixed-fcfs: 12/16 empirical cells, 0/16 certified cells; worst {"coverage":0.29336602366161646,"failureAll":0.21742163199594106,"endFN":0.39660051091729576,"endFP":0.03717824522407079,"slaSuccess":0.7825783680040591,"lossIncludingDrain":1.5679997847941454}.
- fixed-priority: 12/16 empirical cells, 0/16 certified cells; worst {"coverage":0.29336602366161646,"failureAll":0.21834723642283307,"endFN":0.3785508998211631,"endFP":0.03673181665264221,"slaSuccess":0.7816527635771673,"lossIncludingDrain":1.54105763080061}.
- feedback-priority: 12/16 empirical cells, 0/16 certified cells; worst {"coverage":0.2993006681296329,"failureAll":0.19342912878181534,"endFN":0.3549034690816963,"endFP":0.036858079278904846,"slaSuccess":0.8065708712181846,"lossIncludingDrain":1.5147866353543982}.
- skill-full: 10/16 empirical cells, 0/16 certified cells; worst {"coverage":0.20445879897609065,"failureAll":0.21814950996625881,"endFN":0.27705250588096797,"endFP":0.04835499654624437,"slaSuccess":0.7818504900337411,"lossIncludingDrain":1.529712410306781}.
- reserve-1: 12/16 empirical cells, 0/16 certified cells; worst {"coverage":0.24761737026152375,"failureAll":0.2221788870627761,"endFN":0.28320137160959585,"endFP":0.05196991789811232,"slaSuccess":0.7778211129372237,"lossIncludingDrain":1.4546841759974611}.
- reserve-3: 12/16 empirical cells, 0/16 certified cells; worst {"coverage":0.2536720827601418,"failureAll":0.24377718560652756,"endFN":0.3165643803820884,"endFP":0.05301164606661043,"slaSuccess":0.7562228143934726,"lossIncludingDrain":1.5058084303147157}.
- info-fixed: 12/16 empirical cells, 0/16 certified cells; worst {"coverage":0.3521684418932878,"failureAll":0.2226212228036203,"endFN":0.40163626745943387,"endFP":0.02994701228637843,"slaSuccess":0.7773787771963796,"lossIncludingDrain":1.5947169489649509}.
- info-feedback: 12/16 empirical cells, 0/16 certified cells; worst {"coverage":0.2603205099068656,"failureAll":0.2172319873184165,"endFN":0.28203597617660126,"endFP":0.05618116838755261,"slaSuccess":0.7827680126815834,"lossIncludingDrain":1.4462706561053125}.
- info-deadline: 16/16 empirical cells, 0/16 certified cells; worst {"coverage":0.41491694247736555,"failureAll":0.1217530987464169,"endFN":0.24182930627528115,"endFP":0.07080566973180055,"slaSuccess":0.878246901253583,"lossIncludingDrain":1.1281994671732956}.

Pilot-selected reserve reserve-1; confirmation {"phase":"confirm","policy":"reserve-1","complete":true,"worst":{"coverage":0.24761737026152375,"failureAll":0.2221788870627761,"endFN":0.28320137160959585,"endFP":0.05196991789811232,"slaSuccess":0.7778211129372237,"lossIncludingDrain":1.4546841759974611},"empiricalCells":12,"certifiedCells":0,"robustEmpirical":false,"robustCertified":false}. No tuning on confirmation.

Network stationary reference diagnostics: 36/36 pointwise 95% intervals contain reference. These are diagnostics, not equivalence tests; discrepant cells are retained. Results and all gates in E2_QUEUE_P2BC_RESULTS.json. Raw records reproducible by the campaign script; independent raw audit and CI not yet executed.
