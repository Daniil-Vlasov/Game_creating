# python3 sheet.py out.png <колонок> <ширина> <файлы...>: склеить кадры в один лист
import sys
from PIL import Image
o,c,w,*f=sys.argv[1:];c=int(c);w=int(w);I=[]
for x in f:
  i=Image.open(x).convert('RGB');I.append(i.resize((w,i.height*w//i.width)))
h=max(i.height for i in I);R=Image.new('RGB',(c*w,-(-len(I)//c)*h))
for k,i in enumerate(I):R.paste(i,(k%c*w,k//c*h))
R.save(o)
