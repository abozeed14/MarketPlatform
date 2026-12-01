namespace MarketPlatform.Application.Common;

public class Result
{
    public bool IsSuccess { get; }
    public string? ErrorCode { get; }
    public string? ErrorMessage { get; }
    public List<string> Errors { get; }

    protected Result(bool isSuccess, string? errorCode, string? errorMessage, List<string> errors)
    {
        IsSuccess = isSuccess;
        ErrorCode = errorCode;
        ErrorMessage = errorMessage;
        Errors = errors;
    }

    public static Result Success() => new(true, null, null, new List<string>());

    public static Result Failure(
        string errorCode,
        string errorMessage,
        IEnumerable<string>? errors = null) =>
        new(false, errorCode, errorMessage, errors?.ToList() ?? new List<string> { errorCode });
}

public class Result<T> : Result
{
    public T? Value { get; }

    private Result(
        bool isSuccess,
        T? value,
        string? errorCode,
        string? errorMessage,
        List<string> errors)
        : base(isSuccess, errorCode, errorMessage, errors)
    {
        Value = value;
    }

    public static Result<T> Success(T value) =>
        new(true, value, null, null, new List<string>());

    public static new Result<T> Failure(
        string errorCode,
        string errorMessage,
        IEnumerable<string>? errors = null) =>
        new(false, default, errorCode, errorMessage,
            errors?.ToList() ?? new List<string> { errorCode });
}
