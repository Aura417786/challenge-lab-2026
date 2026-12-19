;; y = matrix * x + bias. Every input width is a positive multiple of 16.
;; n is the number of bytes in one input row, m the output channel count.
(module
 (memory (export "memory") 1)
 (func (export "product")
    (param $mat i32) (param $input i32) (param $bias i32) (param $out i32)
    (param $n i32) (param $m i32)
    (local $x i32) (local $stop i32)
    (local $a v128) (local $b v128) (local $c v128) (local $d v128)
    (local.set $stop (i32.add (local.get $input)(local.get $n)))
    (loop $row
       (local.set $x (local.get $input))
       (local.set $a (f32x4.splat (f32.const 0)))
       (local.set $b (local.get $a))
       (local.set $c (local.get $a))
       (local.set $d (local.get $a))
       (loop $strip
          (local.set $a
            (f32x4.add (local.get $a)
              (f32x4.mul (v128.load (local.get $mat)) (v128.load (local.get $x)))))
          (local.set $b
            (f32x4.add (local.get $b)
              (f32x4.mul (v128.load offset=16 (local.get $mat)) (v128.load offset=16 (local.get $x)))))
          (local.set $c
            (f32x4.add (local.get $c)
              (f32x4.mul (v128.load offset=32 (local.get $mat)) (v128.load offset=32 (local.get $x)))))
          (local.set $d
            (f32x4.add (local.get $d)
              (f32x4.mul (v128.load offset=48 (local.get $mat)) (v128.load offset=48 (local.get $x)))))
          (local.set $mat (i32.add (local.get $mat)(i32.const 64)))
          (local.set $x (i32.add (local.get $x)(i32.const 64)))
          (br_if $strip (i32.lt_u (local.get $x)(local.get $stop)))
       )
       (local.set $a
          (f32x4.add (f32x4.add (local.get $a)(local.get $b))
                     (f32x4.add (local.get $c)(local.get $d))))
       (f32.store (local.get $out)
           (f32.add (f32.load (local.get $bias))
              (f32.add
                (f32.add (f32x4.extract_lane 0 (local.get $a)) (f32x4.extract_lane 1 (local.get $a)))
                (f32.add (f32x4.extract_lane 2 (local.get $a)) (f32x4.extract_lane 3 (local.get $a))))))
       (local.set $out (i32.add (local.get $out)(i32.const 4)))
       (local.set $bias (i32.add (local.get $bias)(i32.const 4)))
       (local.set $m (i32.sub (local.get $m)(i32.const 1)))
       (br_if $row (local.get $m))
    )
 )
)
