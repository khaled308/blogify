import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { SubmitHandler, useForm } from "react-hook-form";
import { useState } from "react";
import axios from "../utils/axios";

const registerSchema = z.object({
  username: z.string().min(3, "At least 3 characters"),
  email: z.string().email("Invalid email address"),
  password: z.string().min(6, "At least 6 characters"),
  gender: z.enum(["MALE", "FEMALE"]),
});

type RegisterFormValues = z.infer<typeof registerSchema>;

const Register = () => {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({ resolver: zodResolver(registerSchema) });
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const onSubmit: SubmitHandler<RegisterFormValues> = async (data) => {
    setSaving(true);
    setError(null);
    try {
      await axios.post("/register", data);
      await axios.post("/login", { email: data.email, password: data.password });
      navigate("/posts");
    } catch (err) {
      const message =
        (err as { response?: { data?: { message?: string } } }).response?.data?.message ??
        (err as Error).message;
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="py-16 xl:pb-56 bg-white overflow-hidden">
      <div className="container mx-auto">
        <div className="text-center max-w-md mx-auto">
          <h2 className="mb-4 text-3xl md:text-5xl font-bold font-heading tracking-px-n leading-tight">
            Create your account
          </h2>
          <p className="mb-12 font-medium text-lg text-gray-600 leading-normal">
            Write a post once you are in.
          </p>
          <form onSubmit={handleSubmit(onSubmit)} className="text-left">
            <label className="block mb-5">
              <input
                className="px-4 py-3.5 w-full text-gray-700 font-medium placeholder-gray-500 bg-white outline-none border border-gray-300 rounded-lg focus:ring focus:ring-indigo-300"
                placeholder="Username"
                {...register("username")}
              />
              {errors.username && <span className="text-red-600">{errors.username.message}</span>}
            </label>
            <label className="block mb-5">
              <input
                className="px-4 py-3.5 w-full text-gray-700 font-medium placeholder-gray-500 bg-white outline-none border border-gray-300 rounded-lg focus:ring focus:ring-indigo-300"
                type="email"
                placeholder="Email"
                {...register("email")}
              />
              {errors.email && <span className="text-red-600">{errors.email.message}</span>}
            </label>
            <label className="block mb-5">
              <input
                className="px-4 py-3.5 w-full text-gray-700 font-medium placeholder-gray-500 bg-white outline-none border border-gray-300 rounded-lg focus:ring focus:ring-indigo-300"
                type="password"
                placeholder="Password"
                {...register("password")}
              />
              {errors.password && <span className="text-red-600">{errors.password.message}</span>}
            </label>
            <label className="block mb-6">
              <select
                className="px-4 py-3.5 w-full text-gray-700 font-medium bg-white outline-none border border-gray-300 rounded-lg focus:ring focus:ring-indigo-300"
                defaultValue=""
                {...register("gender")}
              >
                <option value="" disabled>
                  Gender
                </option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
              </select>
              {errors.gender && <span className="text-red-600">Choose one</span>}
            </label>
            {error && <p className="mb-4 text-red-600">{error}</p>}
            <button
              className="py-4 px-8 w-full mb-6 font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
              type="submit"
              disabled={saving}
            >
              {saving ? "Creating..." : "Create account"}
            </button>
            <p className="text-center text-gray-600">
              Already have one?{" "}
              <Link className="text-indigo-600" to="/login">
                Log in
              </Link>
            </p>
          </form>
        </div>
      </div>
    </section>
  );
};

export default Register;
