-- ১. ইউজার প্রোফাইল ও পারমিশন টেবিল
CREATE TABLE public.profiles (
  id UUID REFERENCES auth.users ON DELETE CASCADE PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT,
  role TEXT DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  can_edit_pdf BOOLEAN DEFAULT true,
  can_use_converter BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ২. PDF ফাইল স্টোর করার টেবিল (শুধু Admin আপলোড করবে, User দেখবে ও এডিট করবে)
CREATE TABLE public.pdf_documents (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL,
  file_url TEXT NOT NULL,
  uploaded_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ৩. নতুন ইউজার রেজিস্ট্রেশন করলে অটোমেটিক profiles টেবিলে এড হবে
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    new.id, 
    new.email, 
    COALESCE(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    'user'
  );
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- ৪. Row Level Security (RLS) চালু করা
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdf_documents ENABLE ROW LEVEL SECURITY;

-- সবাই নিজের প্রোফাইল দেখতে পারবে, Admin সব দেখতে ও এডিট করতে পারবে
CREATE POLICY "Public profiles are viewable by authenticated users" 
ON public.profiles FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Admins can update any profile" 
ON public.profiles FOR UPDATE USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
);

-- PDF সবার জন্য দৃশ্যমান, কিন্তু আপলোড/ডিলিট শুধু Admin করতে পারবে
CREATE POLICY "Authenticated users can view PDFs" 
ON public.pdf_documents FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Only Admins can upload PDFs" 
ON public.pdf_documents FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
);

CREATE POLICY "Only Admins can delete PDFs" 
ON public.pdf_documents FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
);

-- ৫. PDF ফাইল রাখার জন্য Storage Bucket তৈরি
INSERT INTO storage.buckets (id, name, public) VALUES ('pdfs', 'pdfs', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Anyone can view PDF files" ON storage.objects FOR SELECT USING (bucket_id = 'pdfs');
CREATE POLICY "Only Admins can upload PDF files" ON storage.objects FOR INSERT WITH CHECK (
  bucket_id = 'pdfs' AND EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
);
