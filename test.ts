// MakeCode compile example. Run on a micro:bit with the v0.1 board attached.
programmableResistor.setResistance(5000)
basic.pause(1000)
programmableResistor.ramp(2000, 10000, 5, programmableResistor.ChangeCurve.Linear)
programmableResistor.stepped(10000, 2000, programmableResistor.Division.Ten, 1)
programmableResistor.periodic(2000, 10000, 5, programmableResistor.Waveform.Sine, 3)
programmableResistor.manualControl(programmableResistor.ManualMode.Buttons, 100)
