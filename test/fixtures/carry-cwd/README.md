# Carry cwd fixture

```bash
mkdir -p nested
cd nested
pwd > ../where.txt
```

```bash
test "$(basename "$PWD")" = "nested"
echo carried > marker.txt
```
