"""Shows everything the blaster hears. listen.py SECONDS [REAL_SIGNALS_WANTED]"""
import sys
import time

import lights

B = lights.Blaster


def main(seconds, wanted):
    def go(blaster):
        blaster.set_socketTimeout(1)
        start, armed, empty, real = time.monotonic(), 0, 0, 0
        while time.monotonic() - start < seconds and real < wanted:
            if time.monotonic() - armed > 12:
                blaster.study_end()
                time.sleep(0.3)
                blaster.study_start()
                armed = time.monotonic()
            code = ((blaster.receive() or {}).get("dps") or {}).get(lights.LEARNED[blaster.control_type])
            if not code:
                continue
            armed = 0
            at = time.monotonic() - start
            if lights.is_signal(code):
                real += 1
                pulses = B.base64_to_pulses(code)
                print(f"{at:.1f}s SIGNAL {code}\n   {len(pulses)} pulses {pulses}\n   NEC {B.pulses_to_nec(pulses)[:1]}", flush=True)
            else:
                empty += 1
                if not code.startswith("AAAAAAAA"):
                    print(f"{at:.1f}s scrap {code}", flush=True)
        blaster.study_end()
        print(f"{empty} empty, {real} real in {time.monotonic() - start:.0f}s")
    lights.with_blaster(go)


main(float(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 1)
